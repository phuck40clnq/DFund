import assert from "node:assert/strict";
import { test } from "node:test";
import { createCipheriv, randomBytes, scrypt } from "node:crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { deriveKeys, newSalt, openWallet, sealWallet } from "../src/walletCrypto.ts";

// docs/plan-1112/04-wallet-auth.md §2.5: the browser library must give the same bytes as the server's
// old scrypt and open the boxes the server locked before.
const nodeScrypt = (password, salt) =>
  new Promise((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

const password = "correct horse battery";
const privateKey = generatePrivateKey();
const address = privateKeyToAccount(privateKey).address;

test("browser scrypt matches the server's old scrypt byte for byte", async () => {
  const salt = newSalt();
  assert.match(salt, /^[0-9a-f]{64}$/);
  const started = Date.now();
  const keys = await deriveKeys(password, salt);
  console.log(`scrypt in Node with @noble/hashes: ${Date.now() - started} ms`);
  const expected = await nodeScrypt(password, salt);
  assert.equal(keys.authKey, expected.subarray(0, 32).toString("hex"));
  assert.deepEqual(Buffer.from(keys.encKey), expected.subarray(32));
});

test("a box sealed here opens again, and only for its own address and key", async () => {
  const keys = await deriveKeys(password, newSalt());
  const box = sealWallet(privateKey, address, keys.encKey);
  assert.equal(box.cipher.length, 132);
  assert.equal(box.iv.length, 24);
  assert.equal(box.tag.length, 32);
  assert.equal(openWallet(box, address.toLowerCase(), keys.encKey), privateKey);
  const other = privateKeyToAccount(generatePrivateKey()).address;
  assert.throws(() => openWallet(box, other, keys.encKey), /Could not open/);
  const wrong = await deriveKeys("wrong password", newSalt());
  assert.throws(() => openWallet(box, address, wrong.encKey), /Could not open/);
});

test("a box locked by the server's old code opens in the browser", async () => {
  const salt = randomBytes(32).toString("hex");
  const key = await nodeScrypt(password, salt);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.subarray(32), iv);
  cipher.setAAD(Buffer.from(address.toLowerCase()));
  const sealed = Buffer.concat([cipher.update(privateKey, "utf8"), cipher.final()]);
  const box = {
    cipher: sealed.toString("hex"),
    iv: iv.toString("hex"),
    tag: cipher.getAuthTag().toString("hex"),
  };
  const keys = await deriveKeys(password, salt);
  assert.equal(openWallet(box, address, keys.encKey), privateKey);
});
