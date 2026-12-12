// Wallet signatures: the registration challenge (A2), sign-in with a wallet (A3), and the smoke-suite fixture
// that only exists in the local test process. See docs/plan-1112/04-wallet-auth.md §7.
import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { getAddress, verifyMessage, type Address } from "viem";
import { createSiweMessage } from "viem/siwe";
import { db } from "./db.js";
import { chain } from "./chain.js";
import { ClientError, addressOf, bodyOf, createRateLimiter, hexOf, textOf } from "./helpers.js";
import { usernameOf } from "./passwords.js";

const testMode = () => process.env.NODE_ENV === "test" && process.env.DEMO_LOCAL === "1";
const CHALLENGE_SECONDS = 300;
// Live challenges kept per wallet and purpose; a new one drops the oldest beyond this.
const LIVE_PER_PURPOSE = 5;
const expired = "Verification expired. Please try again.";

const allowTest = createRateLimiter(100, 60_000);
const testMessage = (address: string, nonce: string) =>
  `DFund sign-in\nWallet: ${address}\nVerification code: ${nonce}\nNetwork: Local demo (31337)`;

/** The page the user signs in on; SIWE binds the message to it. */
function webOrigin() {
  return (
    process.env.WEB_ORIGIN ??
    (process.env.SERVE_WEB === "1" && process.env.RENDER_EXTERNAL_URL
      ? process.env.RENDER_EXTERNAL_URL
      : "http://localhost:5173")
  );
}

/** EIP-4361 message for a challenge (§7.2). */
export function challengeMessage(input: {
  address: Address;
  statement: string;
  nonce: string;
  issuedAt: Date;
  expiresAt: Date;
}) {
  const origin = new URL(webOrigin());
  return createSiweMessage({
    domain: origin.host,
    address: input.address,
    statement: input.statement,
    uri: origin.origin,
    version: "1",
    chainId: chain.id,
    nonce: input.nonce,
    issuedAt: input.issuedAt,
    expirationTime: input.expiresAt,
  });
}

type Session = (
  request: FastifyRequest,
  reply: FastifyReply,
  address: string,
  provider: "password" | "wallet" | "test-wallet",
) => Promise<void>;

export function registerWalletAuth(app: FastifyInstance, openSession: Session) {
  const allowChallenge = createRateLimiter(20, 60_000);
  const allowVerify = createRateLimiter(20, 60_000);

  app.post("/auth/challenge", async (request) => {
    const body = bodyOf(request);
    if (body.purpose === undefined) {
      // The local smoke suite signs in this way; nowhere else (§7.4).
      if (!testMode()) throw new ClientError("Not found", 404);
      if (!allowTest(request.ip))
        throw new ClientError("Too many sign-in attempts. Try again in a minute.", 429);
      const address = addressOf(body.address);
      const nonce = randomBytes(16).toString("hex");
      const expiresAt = new Date(Date.now() + CHALLENGE_SECONDS * 1000);
      await storeChallenge(address, nonce, expiresAt, "test-wallet", null, null);
      return { message: testMessage(address, nonce) };
    }
    if (
      body.purpose !== "register" &&
      body.purpose !== "login" &&
      body.purpose !== "wallet-register"
    )
      throw new ClientError("Unknown challenge purpose");
    if (!allowChallenge(request.ip))
      throw new ClientError("Too many attempts. Try again in a minute.", 429);
    const purpose = body.purpose;
    const username = purpose === "register" ? usernameOf(body.username) : null;
    const address = getAddress(addressOf(body.address));
    if (username) {
      const taken = await db.query("SELECT 1 FROM password_accounts WHERE username=$1", [username]);
      if (taken.rows.length) throw new ClientError("This username is already taken.", 409);
    }
    if (purpose === "wallet-register") {
      const known = await db.query("SELECT 1 FROM users WHERE address=$1", [address.toLowerCase()]);
      if (known.rows.length) throw new ClientError("This wallet already has a DFund account.", 409);
    }
    const nonce = randomBytes(16).toString("hex");
    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_SECONDS * 1000);
    const message = challengeMessage({
      address,
      statement: username
        ? `Create DFund account ${username}`
        : purpose === "wallet-register"
          ? "Create a DFund account with this wallet"
          : "Sign in to DFund",
      nonce,
      issuedAt,
      expiresAt,
    });
    await storeChallenge(address, nonce, expiresAt, purpose, username, message);
    return { message, expiresAt: expiresAt.toISOString() };
  });

  // Sign in with a wallet signature (A3). In the local test process it also serves the smoke fixture,
  // which may create the account; outside it, only existing accounts can sign in (R-69, O12).
  app.post("/auth/verify", async (request, reply) => {
    const test = testMode();
    if (!test && !allowVerify(request.ip))
      throw new ClientError("Too many sign-in attempts. Try again in a minute.", 429);
    const body = bodyOf(request);
    const address = addressOf(body.address);
    const signature = hexOf(body.signature, 65, "Signature");
    const rows = await openChallenges(address, test ? ["test-wallet", "login"] : ["login"]);
    const row = await spendSigned(
      address,
      rows,
      (open) =>
        open.purpose === "login" ? (open.message ?? "") : testMessage(address, open.nonce),
      signature,
    );

    if (row.purpose === "test-wallet") {
      const displayName = textOf(body.displayName, 2, 60, "Display name");
      await db.query(
        "INSERT INTO users(address, display_name) VALUES($1,$2) ON CONFLICT(address) DO UPDATE SET display_name = $2",
        [address.toLowerCase(), displayName],
      );
      // Keep invite rows in sync so member lists show the latest name.
      await db.query("UPDATE draft_members SET display_name = $2 WHERE address = $1", [
        address.toLowerCase(),
        displayName,
      ]);
      await openSession(request, reply, address, "test-wallet");
      return { address, displayName };
    }
    const user = await db.query<{
      display_name: string;
      username: string | null;
      key_seen_by_server: boolean | null;
    }>(
      `SELECT u.display_name, p.username, p.key_seen_by_server
         FROM users u LEFT JOIN password_accounts p ON p.address = u.address WHERE u.address = $1`,
      [address.toLowerCase()],
    );
    const account = user.rows[0];
    if (!account) throw new ClientError("This wallet has no DFund account.", 404);
    await openSession(request, reply, address, "wallet");
    return {
      user: {
        address: getAddress(address),
        username: account.username,
        displayName: account.display_name,
        keySeenByServer: account.key_seen_by_server ?? false,
      },
    };
  });
}

type Challenge = {
  nonce: string;
  purpose: string;
  message: string | null;
  username: string | null;
};

/** Adds a challenge keyed by its nonce: asking again never replaces another live one for this wallet. */
async function storeChallenge(
  address: string,
  nonce: string,
  expiresAt: Date,
  purpose: string,
  username: string | null,
  message: string | null,
) {
  const wallet = address.toLowerCase();
  await db.query("DELETE FROM challenges WHERE expires_at <= now()");
  await db.query(
    `INSERT INTO challenges(address, nonce, expires_at, purpose, username, message)
     VALUES($1,$2,$3,$4,$5,$6)`,
    [wallet, nonce, expiresAt.toISOString(), purpose, username, message],
  );
  await db.query(
    `DELETE FROM challenges WHERE address = $1 AND purpose = $2 AND nonce NOT IN (
       SELECT nonce FROM challenges WHERE address = $1 AND purpose = $2
        ORDER BY created_at DESC LIMIT ${LIVE_PER_PURPOSE})`,
    [wallet, purpose],
  );
}

/** The live challenges for `address`, newest first; reading them spends nothing. */
async function openChallenges(address: string, purposes: string[]): Promise<Challenge[]> {
  const challenge = await db.query<Challenge>(
    `SELECT nonce, purpose, message, username FROM challenges
      WHERE address = $1 AND expires_at > now() AND purpose = ANY($2) ORDER BY created_at DESC`,
    [address.toLowerCase(), purposes],
  );
  if (!challenge.rows.length) throw new ClientError(expired);
  return challenge.rows;
}

/** Finds the challenge this signature signed, then spends only that nonce, exactly once; junk spends nothing. */
async function spendSigned(
  address: Address,
  rows: Challenge[],
  messageOf: (row: Challenge) => string,
  signature: `0x${string}`,
): Promise<Challenge> {
  for (const row of rows) {
    const message = messageOf(row);
    if (!message || !(await verifyMessage({ address, message, signature }))) continue;
    const spent = await db.query(
      `DELETE FROM challenges WHERE nonce = $1 AND address = $2 AND purpose = $3 AND expires_at > now()
       RETURNING 1`,
      [row.nonce, address.toLowerCase(), row.purpose],
    );
    if (!spent.rows.length) throw new ClientError(expired);
    return row;
  }
  throw new ClientError("Invalid signature", 401);
}

/** Spends a MetaMask-only registration challenge (A6) once the wallet's signature checks out. */
export async function consumeWalletRegisterChallenge(address: Address, signature: `0x${string}`) {
  const rows = await openChallenges(address, ["wallet-register"]);
  await spendSigned(address, rows, (row) => row.message ?? "", signature);
}

/** Spends a registration challenge issued for `username` once the signature checks out (§3 step 9.4–9.5). */
export async function consumeRegisterChallenge(
  address: Address,
  username: string,
  signature: `0x${string}`,
) {
  const rows = (await openChallenges(address, ["register"])).filter(
    (row) => row.message && row.username === username,
  );
  if (!rows.length) throw new ClientError(expired);
  await spendSigned(address, rows, (row) => row.message ?? "", signature);
}
