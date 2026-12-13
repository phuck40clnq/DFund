import assert from "node:assert/strict";
import { test } from "node:test";
import { ownershipText } from "../src/ownership.ts";

// The contribution confirmation shows units with separators and the share they give after signing.
test("ownershipText shows separated units and the share after the contribution", () => {
  assert.equal(ownershipText(80_000_000n, 0n, 0n), "80,000,000 (your share: 100%)");
  assert.equal(ownershipText(80_000_000n, 0n, 50_000_000n), "80,000,000 (your share: 61.53%)");
  assert.equal(ownershipText(10n, 10n, 30n), "10 (your share: 50%)");
});
