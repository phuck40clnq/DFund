import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Every backend source file the server can load: relative static and dynamic imports from bootstrap.ts. */
function serverFiles(): Set<string> {
  const seen = new Set<string>();
  const queue = ["bootstrap.ts"];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(resolve(import.meta.dirname, file), "utf8");
    for (const match of text.matchAll(/(?:from|import\()\s*["']\.\/([\w.-]+)\.js["']/g))
      queue.push(`${match[1]}.ts`);
  }
  return seen;
}

// R-74 (docs/plan-1112/02-rules.md): the server never signs fund transactions. The demo-funds job signs as
// seed accounts, so it runs only as a one-off step before the server starts (scripts/demo.mjs).
test("the server never loads the demo-funds job, which signs fund transactions (R-74)", () => {
  const files = serverFiles();
  assert.ok(files.has("index.ts") && files.has("drafts.ts"), "the walk must reach the server");
  assert.equal(files.has("demoFunds.ts"), false);
});
