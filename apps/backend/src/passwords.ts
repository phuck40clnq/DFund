import {
  createHash,
  scrypt,
  randomBytes,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { ClientError } from "./validation.js";

export function usernameOf(value: unknown) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_]{3,30}$/.test(value.trim()))
    throw new ClientError("Username must be 3–30 letters, numbers or underscores.");
  return value.trim().toLowerCase();
}

export function credentials(body: Record<string, unknown>) {
  const username = usernameOf(body.username);
  if (typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128)
    throw new ClientError("Password must be 8–128 characters.");
  return { username, password: body.password };
}
export function derivePassword(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}
export async function protectWallet(password: string, privateKey: string, address: string) {
  const salt = randomBytes(32).toString("hex");
  const key = await derivePassword(password, salt);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.subarray(32), iv);
  cipher.setAAD(Buffer.from(address.toLowerCase()));
  const encrypted = Buffer.concat([cipher.update(privateKey, "utf8"), cipher.final()]);
  return {
    salt,
    password_hash: key.subarray(0, 32).toString("hex"),
    wallet_cipher: encrypted.toString("hex"),
    wallet_iv: iv.toString("hex"),
    wallet_tag: cipher.getAuthTag().toString("hex"),
  };
}
export type PasswordAccount = Awaited<ReturnType<typeof protectWallet>> & {
  address: string;
  username: string;
};
export async function unlockWallet(password: string, row: PasswordAccount | undefined) {
  // Derive even for an unknown username to avoid a cheap username timing oracle.
  const key = await derivePassword(password, row?.salt ?? "0".repeat(64));
  if (!row || !timingSafeEqual(key.subarray(0, 32), Buffer.from(row.password_hash, "hex")))
    throw new ClientError("Incorrect username or password.", 401);
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key.subarray(32),
    Buffer.from(row.wallet_iv, "hex"),
  );
  cipher.setAAD(Buffer.from(row.address.toLowerCase()));
  cipher.setAuthTag(Buffer.from(row.wallet_tag, "hex"));
  return Buffer.concat([
    cipher.update(Buffer.from(row.wallet_cipher, "hex")),
    cipher.final(),
  ]).toString("utf8");
}

// ---------------------------------------------------------------- plan-1112 A2 (04-wallet-auth.md §2)
// The browser runs scrypt and sends only `authKey`; the server keeps SHA-256 of its 32 bytes. The two
// functions above keep their old meaning and now only serve the demo seed, whose manifest rows are raw.

export type StoredAccount = {
  address: string;
  username: string;
  salt: string;
  password_hash: string;
  hash_version: number;
  wallet_cipher: string;
  wallet_iv: string;
  wallet_tag: string;
  key_seen_by_server: boolean;
};

/** `password_hash` for an `authKey`: SHA-256 over the 32 bytes, not over the hex text. */
export function authKeyHash(authKey: Buffer): string {
  return createHash("sha256").update(authKey).digest("hex");
}

/** Constant-time check; unknown accounts and old-format rows always fail (§2.4 step 4). */
export function verifyAuthKey(authKey: Buffer, row: StoredAccount | undefined): boolean {
  const hashed = createHash("sha256").update(authKey).digest();
  const stored =
    row && row.hash_version === 2 && /^[0-9a-f]{64}$/.test(row.password_hash)
      ? Buffer.from(row.password_hash, "hex")
      : Buffer.alloc(32);
  return timingSafeEqual(hashed, stored) && row?.hash_version === 2;
}

/** Salt for a username nobody has, the same on every call, so `/auth/salt` does not reveal it (§2.3 b). */
export function fakeSalt(username: string): string {
  return createHash("sha256").update(`dfund-fake-salt:${username}`, "utf8").digest("hex");
}

/** A lowercase hex field of exactly `length` characters. */
export function hexField(value: unknown, length: number, name: string): string {
  if (typeof value !== "string" || value.length !== length || !/^[0-9a-f]+$/.test(value))
    throw new ClientError(`Invalid ${name}`);
  return value;
}
