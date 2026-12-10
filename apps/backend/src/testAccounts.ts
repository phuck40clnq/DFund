// Test helper: does what the browser does in docs/plan-1112/04-wallet-auth.md §3–§5, with Node's crypto.
// Used only by tests; the server itself never creates or opens a key.
import { createDecipheriv } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { derivePassword, protectWallet } from "./passwords.js";

let ip = 0;
/** A fresh client address per request, so tests do not trip the per-IP rate limits. */
export const nextIp = () => `10.0.${Math.floor(++ip / 250)}.${(ip % 250) + 1}`;

export type BrowserAccount = {
  username: string;
  password: string;
  privateKey: Hex;
  address: string;
  cookie: string;
};

/** The registration body the browser would send, after a challenge from `/auth/challenge`. */
export async function registrationBody(
  app: FastifyInstance,
  username: string,
  password: string,
  privateKey: Hex = generatePrivateKey(),
) {
  const account = privateKeyToAccount(privateKey);
  const challenge = await app.inject({
    method: "POST",
    url: "/auth/challenge",
    remoteAddress: nextIp(),
    payload: { purpose: "register", username, address: account.address },
  });
  if (challenge.statusCode !== 200) return { challenge, body: null, account };
  const signature = await account.signMessage({ message: challenge.json().message });
  // protectWallet runs the same scrypt and AES-GCM as the browser; its first half is the authKey.
  const box = await protectWallet(password, privateKey, account.address.toLowerCase());
  return {
    challenge,
    account,
    body: {
      username,
      address: account.address,
      salt: box.salt,
      authKey: box.password_hash,
      wallet: { cipher: box.wallet_cipher, iv: box.wallet_iv, tag: box.wallet_tag },
      signature,
    },
  };
}

export async function registerInBrowser(
  app: FastifyInstance,
  username: string,
  password: string,
): Promise<BrowserAccount> {
  const privateKey = generatePrivateKey();
  const { body, challenge } = await registrationBody(app, username, password, privateKey);
  if (!body) throw new Error(`challenge failed: ${challenge.statusCode} ${challenge.body}`);
  const result = await app.inject({
    method: "POST",
    url: "/auth/register",
    remoteAddress: nextIp(),
    payload: body,
  });
  if (result.statusCode !== 200) throw new Error(`register failed: ${result.body}`);
  const cookie = result.cookies[0];
  if (!cookie) throw new Error("register set no cookie");
  return {
    username,
    password,
    privateKey,
    address: result.json().user.address,
    cookie: `${cookie.name}=${cookie.value}`,
  };
}

/** `authKey` for a password, using the salt the server hands out. */
export async function authKeyFor(app: FastifyInstance, username: string, password: string) {
  const salt = await app.inject({
    method: "POST",
    url: "/auth/salt",
    remoteAddress: nextIp(),
    payload: { username },
  });
  const key = await derivePassword(password, salt.json().salt);
  return { authKey: key.subarray(0, 32).toString("hex"), encKey: key.subarray(32) };
}

/** Opens a box the way the browser does; throws on a wrong key or address. */
export function openBox(
  box: { cipher: string; iv: string; tag: string },
  address: string,
  encKey: Buffer,
) {
  const decipher = createDecipheriv("aes-256-gcm", encKey, Buffer.from(box.iv, "hex"));
  decipher.setAAD(Buffer.from(address.toLowerCase()));
  decipher.setAuthTag(Buffer.from(box.tag, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(box.cipher, "hex")),
    decipher.final(),
  ]).toString("utf8") as Hex;
}
