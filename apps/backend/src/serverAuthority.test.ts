import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (file: string) => readFileSync(resolve(import.meta.dirname, file), "utf8");

/** Every backend source file the server can load: relative static and dynamic imports from bootstrap.ts. */
function serverFiles(): Set<string> {
  const seen = new Set<string>();
  const queue = ["bootstrap.ts"];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const match of source(file).matchAll(/(?:from|import\()\s*["']\.\/([\w.-]+)\.js["']/g))
      queue.push(`${match[1]}.ts`);
  }
  return seen;
}

// R-74 (docs/plan-1112/02-rules.md): the server never signs SharedFund transactions. The demo-funds job
// signs them as seed accounts, so it runs only as a one-off step before the server starts (scripts/demo.mjs).
test("the server never loads the demo-funds job, which signs SharedFund transactions (R-74)", () => {
  const files = serverFiles();
  assert.ok(files.has("index.ts") && files.has("drafts.ts"), "the walk must reach the server");
  assert.equal(files.has("demoFunds.ts"), false);
});

/** Server files that may hold a key or sign, and the plan-1112 rule that allows each one. */
const allowedSigners = new Map([
  ["relayer.ts", "O4: the relayer stays for old club funds only; R-74 covers SharedFund"],
  ["testFunding.ts", "test tokens and local gas for the caller's own wallet, never a fund"],
  ["demoSeed.ts", "R-66: the demo dataset import opens seed keys, for old club funds"],
  ["passwords.ts", "defines unlockWallet, which the demo dataset import uses (R-66)"],
]);
const signing =
  /signTransaction|sendTransaction\(|sendRawTransaction\(|writeContract\(|unlockWallet\(|privateKeyToAccount\(|mnemonicToAccount\(/;

test("only the listed server files can hold a key or sign", () => {
  const signers = [...serverFiles()].filter((file) => signing.test(source(file))).sort();
  assert.deepEqual(
    signers.filter((file) => !allowedSigners.has(file)),
    [],
  );
  assert.ok(signing.test(source("demoFunds.ts")), "the pattern must catch the demo-funds job");
});
