import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.NODE_ENV = "development";
process.env.DEMO_LOCAL = "1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-sessions-schema-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
after(closeDatabase);

// 04-wallet-auth.md §7.1 #5–6: a 'wallet' session comes only from a wallet sign-in that says so. The schema
// runs again on every start, so each test starts from the state an older start left behind.
const address = "0x00000000000000000000000000000000000000a1";
const insert = (token: string, provider?: string) =>
  db.query(
    provider === undefined
      ? "INSERT INTO sessions(token_hash,address,expires_at) VALUES($1,$2,now()+interval '1 hour')"
      : "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour',$3)",
    provider === undefined ? [token, address] : [token, address, provider],
  );
const sessions = async () =>
  (
    await db.query<{ token_hash: string; auth_provider: string }>(
      "SELECT token_hash, auth_provider FROM sessions ORDER BY token_hash",
    )
  ).rows;
const column = async () =>
  (
    await db.query<{ column_default: string | null; is_nullable: string }>(
      "SELECT column_default, is_nullable FROM information_schema.columns WHERE table_name='sessions' AND column_name='auth_provider'",
    )
  ).rows[0];

test("a database from the old schema: default-filled sessions are signed out, the default is gone", async () => {
  // What older starts built: sessions before the column existed, then the column with DEFAULT 'wallet'.
  await db.query("CREATE TABLE users (address text PRIMARY KEY, display_name text NOT NULL)");
  await db.query("INSERT INTO users(address,display_name) VALUES($1,'old')", [address]);
  await db.query(
    "CREATE TABLE sessions (token_hash text PRIMARY KEY, address text NOT NULL REFERENCES users(address), expires_at timestamptz NOT NULL)",
  );
  await insert("before-column");
  await db.query("ALTER TABLE sessions ADD COLUMN auth_provider text NOT NULL DEFAULT 'wallet'");
  await insert("by-default");
  await insert("password-row", "password");
  assert.equal((await sessions()).filter((row) => row.auth_provider === "wallet").length, 2);

  await initializeDatabase();
  assert.deepEqual(await sessions(), [{ token_hash: "password-row", auth_provider: "password" }]);
  assert.deepEqual(await column(), { column_default: null, is_nullable: "NO" });
});

test("a session that names no provider is refused", async () => {
  await assert.rejects(insert("no-provider"), /auth_provider/);
});

test("a later start keeps sessions that named their provider, including wallet ones", async () => {
  await insert("wallet-row", "wallet");
  await initializeDatabase();
  await initializeDatabase();
  assert.deepEqual(await sessions(), [
    { token_hash: "password-row", auth_provider: "password" },
    { token_hash: "wallet-row", auth_provider: "wallet" },
  ]);
  assert.deepEqual(await column(), { column_default: null, is_nullable: "NO" });
});
