import assert from "node:assert/strict";
import { test } from "node:test";
import { resetPaths } from "./demo-reset.mjs";

// After a reset the chain and the database start empty, so progress files that name funds and
// steps of the old chain must go too; otherwise the next setup run skips work it still has to do.
test("a reset removes the progress files of the old chain", () => {
  assert.ok(resetPaths.includes(".demo/demo-setup.json"), "e2e/demo-setup.mjs progress");
  assert.ok(resetPaths.includes(".demo/seed/funds-status.json"), "demo funds progress");
});

// 08-demo.md §2: the "đầu demo" copy lives in .demo/backups/, and the seed dataset and the
// demo account passwords are reused after a reset.
test("a reset keeps backups, the seed dataset and the demo passwords", () => {
  for (const kept of [
    ".demo",
    ".demo/backups",
    ".demo/seed",
    ".demo/seed/manifest.json",
    ".demo/demo-accounts.json",
  ])
    assert.equal(
      resetPaths.some((path) => path === kept || kept.startsWith(`${path}/`)),
      false,
      kept,
    );
});
