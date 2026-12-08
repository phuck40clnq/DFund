import { scryptAsync } from "@noble/hashes/scrypt";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";
import { gcm } from "@noble/ciphers/aes";
import { randomBytes } from "@noble/ciphers/webcrypto";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";

// The account key is created, locked and opened here, in the browser (docs/plan-1112/04-wallet-auth.md §2–§5).
// The format matches what the server wrote before (apps/backend/src/passwords.ts): scrypt N=32768, r=8, p=3,
// 64 bytes; the first 32 bytes are the `authKey` sent to the server, the last 32 the AES-256-GCM key, which
// never leaves this page. The salt is the 64-character hex string itself, as UTF-8.

export type WalletBox = { cipher: string; iv: string; tag: string };
export type DerivedKeys = { authKey: string; encKey: Uint8Array };

const SCRYPT = { N: 32768, r: 8, p: 3, dkLen: 64, maxmem: 64 * 1024 * 1024 + 1024 } as const;

/** 32 random bytes written as 64 lowercase hex characters, like the server's old salts. */
export function newSalt(): string {
  return bytesToHex(randomBytes(32));
}

export async function deriveKeys(
  password: string,
  salt: string,
  onProgress?: (fraction: number) => void,
): Promise<DerivedKeys> {
  const derived = await scryptAsync(utf8ToBytes(password), utf8ToBytes(salt), {
    ...SCRYPT,
    ...(onProgress ? { onProgress } : {}),
  });
  return { authKey: bytesToHex(derived.subarray(0, 32)), encKey: derived.slice(32) };
}

/** Locks `privateKey` with `encKey`; the address (lowercase) is bound as additional data. */
export function sealWallet(privateKey: Hex, address: string, encKey: Uint8Array): WalletBox {
  const iv = randomBytes(12);
  const sealed = gcm(encKey, iv, utf8ToBytes(address.toLowerCase())).encrypt(
    utf8ToBytes(privateKey),
  );
  return {
    cipher: bytesToHex(sealed.subarray(0, sealed.length - 16)),
    iv: bytesToHex(iv),
    tag: bytesToHex(sealed.subarray(sealed.length - 16)),
  };
}

/** Opens a box and checks the key controls `address`; throws when either fails. */
export function openWallet(box: WalletBox, address: string, encKey: Uint8Array): Hex {
  let key: string;
  try {
    const opened = gcm(encKey, hexToBytes(box.iv), utf8ToBytes(address.toLowerCase())).decrypt(
      hexToBytes(box.cipher + box.tag),
    );
    key = new TextDecoder().decode(opened);
  } catch {
    throw new Error("Could not open this account's wallet.");
  }
  if (!/^0x[0-9a-f]{64}$/i.test(key)) throw new Error("Could not open this account's wallet.");
  if (privateKeyToAccount(key as Hex).address.toLowerCase() !== address.toLowerCase())
    throw new Error("Could not open this account's wallet.");
  return key as Hex;
}
