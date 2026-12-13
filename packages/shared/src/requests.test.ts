import assert from "node:assert/strict";
import { test } from "node:test";
import { fundingRequestDigest, type FundingRequestContent } from "./requests.js";

const request: FundingRequestContent = {
  id: "request-1",
  fund_address: "0x" + "1".repeat(40),
  creator: "0x" + "2".repeat(40),
  title: "Workshop materials",
  details: "Books: 15 tUSD. Printing: 10 tUSD.",
  recipient: "0x" + "3".repeat(40),
  amount: "25000000",
  version: 2,
};

test("funding request encoding matches the independently calculated canonical hash", () => {
  assert.equal(
    fundingRequestDigest(request),
    "0xfd7d7d7d6a42801ad511e4b5db17137321c2f06817607dae205d8ca81d0857c6",
  );
});

test("changing any reviewed request field changes its digest", () => {
  const digest = fundingRequestDigest(request);
  for (const change of [
    { id: "request-2" },
    { fund_address: "0x" + "4".repeat(40) },
    { creator: "0x" + "4".repeat(40) },
    { title: "Other materials" },
    { details: "Different plan and budget" },
    { recipient: "0x" + "4".repeat(40) },
    { amount: "26000000" },
    { version: 3 },
  ])
    assert.notEqual(fundingRequestDigest({ ...request, ...change }), digest);
});
