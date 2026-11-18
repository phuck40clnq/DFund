import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ClientError,
  addressOf,
  createRateLimiter,
  hexOf,
  numberOf,
  textOf,
  uuidOf,
} from "./validation.js";

const status = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    assert.ok(error instanceof ClientError, String(error));
    return error.statusCode;
  }
  return null;
};

test("addresses are checksummed and malformed ones are a client error", () => {
  assert.equal(
    addressOf("0x70997970c51812dc3a010c7d01b50e0d17dc79c8"),
    "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  );
  assert.equal(
    status(() => addressOf("0x1234")),
    400,
  );
  assert.equal(
    status(() => addressOf(undefined)),
    400,
  );
});

test("text is trimmed and length-checked", () => {
  assert.equal(textOf("Class fund", 2, 80, "Fund name"), "Class fund");
  assert.equal(
    status(() => textOf(" a ", 2, 80, "Fund name")),
    400,
  );
  assert.equal(
    status(() => textOf("x".repeat(81), 2, 80, "Fund name")),
    400,
  );
  assert.equal(
    status(() => textOf(42, 2, 80, "Fund name")),
    400,
  );
});

test("numbers must be integers within range", () => {
  assert.equal(numberOf(3600, 3600, 86400, "Legacy shared fund"), 3600);
  for (const value of [3599, 86401, 1.5, "3600", null]) {
    assert.equal(
      status(() => numberOf(value, 3600, 86400, "Legacy shared fund")),
      400,
    );
  }
});

test("hex values need the exact byte length", () => {
  const txHash = `0x${"ab".repeat(32)}`;
  assert.equal(hexOf(txHash, 32, "Transaction hash"), txHash);
  assert.equal(
    status(() => hexOf(`0x${"ab".repeat(31)}`, 32, "Transaction hash")),
    400,
  );
  assert.equal(
    status(() => hexOf(`0x${"zz".repeat(32)}`, 32, "Transaction hash")),
    400,
  );
});

test("a malformed id is reported as not found instead of reaching the database", () => {
  assert.equal(
    uuidOf("3F2504E0-4F89-11D3-9A0C-0305E82C3301", "Not found"),
    "3f2504e0-4f89-11d3-9a0c-0305e82c3301",
  );
  assert.equal(
    status(() => uuidOf("abc", "Not found")),
    404,
  );
  assert.equal(
    status(() => uuidOf("'; DROP TABLE drafts; --", "Not found")),
    404,
  );
});

test("rate limiter blocks after the limit and recovers in the next window", () => {
  let time = 0;
  const allow = createRateLimiter(2, 1000, () => time);
  assert.deepEqual([allow("a"), allow("a"), allow("a")], [true, true, false]);
  assert.equal(allow("b"), true);
  time = 1000;
  assert.equal(allow("a"), true);
});
