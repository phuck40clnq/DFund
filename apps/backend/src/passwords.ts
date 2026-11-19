import {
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
