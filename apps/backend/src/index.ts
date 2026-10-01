import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import staticFiles from "@fastify/static";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { isAddress } from "viem";
import { registerAuthRoutes } from "./auth.js";
import { registerDraftRoutes } from "./drafts.js";
import { db, initializeDatabase } from "./db.js";
import { ClientError } from "./helpers.js";
import { registerEvidenceRoutes } from "./evidence.js";
import { registerHistoryRoutes, syncAllFunds } from "./indexer.js";
import { registerRelayRoutes, relayerAddress } from "./relayer.js";
import { chain } from "./chain.js";

const local = process.env.DEMO_LOCAL === "1";
const serveWeb = process.env.SERVE_WEB === "1";
if (!local && !isAddress(process.env.FACTORY_ADDRESS ?? ""))
  throw new Error("FACTORY_ADDRESS must be a deployed fund factory address");
const webOrigin =
  process.env.WEB_ORIGIN ??
  (serveWeb && process.env.RENDER_EXTERNAL_URL
    ? process.env.RENDER_EXTERNAL_URL
    : "http://localhost:5173");
const app = Fastify({
  logger: { level: local ? "warn" : "info" },
  bodyLimit: 32_768,
  trustProxy: !local,
});
await app.register(cors, { origin: webOrigin, credentials: true });
await app.register(cookie);
await initializeDatabase();

// The session cookie is SameSite=None in production, so a state-changing request must also
// prove it came from the web app. Browsers always send Origin on cross-site POST/PATCH/DELETE.
app.addHook("onRequest", async (request) => {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.origin;
  if (origin && origin !== webOrigin)
    throw new ClientError("Yêu cầu không đến từ ứng dụng DFund", 403);
});

app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ClientError) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  const status =
    typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 500;
  if (status >= 400 && status < 500) {
    // Fastify's own validation failures, such as a malformed JSON body.
    return reply.code(status).send({ error: "Yêu cầu không hợp lệ" });
  }
  app.log.error(error);
  return reply.code(500).send({ error: "Máy chủ gặp lỗi. Vui lòng thử lại." });
});
app.get("/health", async () => {
  await db.query("SELECT 1");
  return { status: "ok", service: "dfund-backend" };
});
app.get("/config", async () => ({
  chainId: chain.id,
  factoryAddress: process.env.FACTORY_ADDRESS ?? null,
  explorer: local ? null : "https://sepolia.basescan.org",
  relayer: relayerAddress !== null,
}));
registerAuthRoutes(app);
registerDraftRoutes(app);
registerHistoryRoutes(app);
registerEvidenceRoutes(app);
registerRelayRoutes(app);

if (serveWeb) {
  const webRoot = resolve(import.meta.dirname, "../../web/dist");
  if (!existsSync(resolve(webRoot, "index.html")))
    throw new Error("SERVE_WEB requires a built apps/web/dist directory");
  await app.register(staticFiles, { root: webRoot, prefix: "/" });
  app.setNotFoundHandler((request, reply) => {
    if (request.method === "GET" && request.headers.accept?.includes("text/html"))
      return reply.sendFile("index.html");
    return reply.code(404).send({ error: "Không tìm thấy trang" });
  });
}

await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? "127.0.0.1" });
void syncAllFunds(app);
// Anvil mines instantly, so poll often in the demo; public RPCs get a gentler interval.
setInterval(() => void syncAllFunds(app), local ? 3_000 : 30_000).unref();
