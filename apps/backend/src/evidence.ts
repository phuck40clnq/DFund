import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { fundAbi } from "@dfund/shared";
import { publicClient } from "./chain.js";
import { db } from "./db.js";
import { refreshFund } from "./indexer.js";
import {
  ClientError,
  bodyOf,
  createRateLimiter,
  hexOf,
  requireFundMember,
  textOf,
} from "./helpers.js";

/** Documents are stored here, but only their SHA-256 is anchored on-chain, so a swap is always visible. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FUND_BYTES = 20 * 1024 * 1024;
const MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
]);
const allowUpload = createRateLimiter(process.env.DEMO_LOCAL === "1" ? 300 : 30, 60 * 60_000);

export function registerEvidenceRoutes(app: FastifyInstance) {
  app.post<{ Params: { address: string } }>(
    "/funds/:address/evidence",
    // A 2 MB file is about 2.8 MB once base64-encoded; the app-wide limit is far smaller.
    { bodyLimit: 3_200_000 },
    async (request) => {
      const { user, fund } = await requireFundMember(request, request.params.address);
      const canAttach = await publicClient.readContract({
        address: fund,
        abi: fundAbi,
        functionName: "isMember",
        args: [user],
      });
      if (!canAttach)
        throw new ClientError("Only fund approvers can upload on-chain attachments", 403);
      if (!allowUpload(user.toLowerCase()))
        throw new ClientError("Too many uploads. Try again later.", 429);
      const body = bodyOf(request);
      const name = textOf(body.name, 1, 120, "File name");
      const mime = typeof body.mimeType === "string" ? body.mimeType : "";
      if (!MIME_TYPES.has(mime))
        throw new ClientError("Choose a PDF, PNG, JPEG, WebP or plain text file");
      if (
        typeof body.data !== "string" ||
        body.data.length > 3_000_000 ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)
      )
        throw new ClientError("Invalid file data");
      const data = Buffer.from(body.data, "base64");
      if (data.length === 0 || data.length > MAX_FILE_BYTES)
        throw new ClientError("The file must be between 1 byte and 2 MB");
      const digest = `0x${createHash("sha256").update(data).digest("hex")}`;
      if (body.digest !== undefined && hexOf(body.digest, 32, "File hash").toLowerCase() !== digest)
        throw new ClientError("The file hash does not match its contents");
      const used = await db.query<{ total: string }>(
        "SELECT COALESCE(sum(size), 0) AS total FROM evidence WHERE fund_address = $1",
        [fund.toLowerCase()],
      );
      if (Number(used.rows[0]?.total ?? 0) + data.length > MAX_FUND_BYTES)
        throw new ClientError("The fund has reached its 20 MB attachment limit");
      await db.query(
        "INSERT INTO evidence(fund_address, digest, file_name, mime_type, size, data, uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
        [fund.toLowerCase(), digest, name, mime, data.length, data, user.toLowerCase()],
      );
      return { digest, size: data.length };
    },
  );

  // Evidence anchored on-chain, optionally for one proposal, joined with the files stored here.
  app.get<{ Params: { address: string }; Querystring: { proposal?: string } }>(
    "/funds/:address/evidence",
    async (request) => {
      const { fund } = await requireFundMember(request, request.params.address);
      const proposal = request.query.proposal;
      if (proposal !== undefined && !/^\d{1,18}$/.test(proposal))
        throw new ClientError("Invalid proposal ID");
      const { stale } = await refreshFund(app, fund);
      const rows = await db.query(
        `SELECT e.args->>'id' AS proposal_id, e.args->>'digest' AS digest, e.args->>'label' AS label,
                e.args->>'member' AS member, e.block_time, e.transaction_hash,
                f.file_name, f.mime_type, f.size
           FROM fund_events e
           LEFT JOIN evidence f ON f.fund_address = e.fund_address AND lower(f.digest) = lower(e.args->>'digest')
          WHERE e.fund_address = $1 AND e.event_name = 'EvidenceAttached'
            ${proposal === undefined ? "" : "AND e.args->>'id' = $2"}
          ORDER BY e.block_number DESC, e.log_index DESC LIMIT 200`,
        proposal === undefined ? [fund.toLowerCase()] : [fund.toLowerCase(), proposal],
      );
      return { evidence: rows.rows, stale };
    },
  );

  app.get<{ Params: { address: string; digest: string } }>(
    "/funds/:address/evidence/:digest",
    async (request, reply) => {
      const { fund } = await requireFundMember(request, request.params.address);
      const digest = hexOf(request.params.digest, 32, "File hash").toLowerCase();
      const file = await db.query<{ file_name: string; mime_type: string; data: Buffer }>(
        "SELECT file_name, mime_type, data FROM evidence WHERE fund_address = $1 AND lower(digest) = $2",
        [fund.toLowerCase(), digest],
      );
      const row = file.rows[0];
      if (!row) throw new ClientError("File not found for this hash", 404);
      // Always a download, never rendered inside the app's origin.
      return reply
        .header("Content-Type", row.mime_type)
        .header(
          "Content-Disposition",
          `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
        )
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "sandbox")
        .send(Buffer.from(row.data));
    },
  );
}
