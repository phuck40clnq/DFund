import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import {
  createAnvilPersistence,
  decodeAnvilState,
  prepareAnvilState,
  writeAnvilCheckpoint,
} from "./anvil-state.mjs";

const snapshot = (height = 1) =>
  JSON.stringify({
    block: { number: `0x${height.toString(16)}` },
    best_block_number: height,
    accounts: { "0x1234": { balance: String(height), storage: {} } },
    blocks: [{ transactions: [{ transaction: { hash: "0xabc" } }] }],
    transactions: [{ info: { transaction_hash: "0xabc" } }],
  });

function files(t) {
  const base = resolve(import.meta.dirname, "../.demo");
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, "dfund-state-test-"));
  t.after(() => {
    if (dirname(root) !== base || !basename(root).startsWith("dfund-state-test-"))
      throw new Error("Unexpected test directory; refusing cleanup");
    rmSync(root, { recursive: true, force: true });
  });
  return { root, file: join(root, "anvil-state.json") };
}

test("decodes JSON, raw hex and compressed RPC state without altering it", () => {
  const text = snapshot();
  for (const value of [
    text,
    `0x${Buffer.from(text).toString("hex")}`,
    `0x${gzipSync(text).toString("hex")}`,
  ])
    assert.equal(decodeAnvilState(value).text, text);
});

test("checkpoint rotation retains the immediately previous complete chain", (t) => {
  const { file } = files(t);
  writeAnvilCheckpoint(file, snapshot(1));
  writeAnvilCheckpoint(file, snapshot(2));
  assert.equal(readFileSync(file, "utf8"), snapshot(2));
  assert.equal(readFileSync(`${file}.bak`, "utf8"), snapshot(1));
});

test("a truncated RPC response cannot replace the primary or backup", (t) => {
  const { file } = files(t);
  writeAnvilCheckpoint(file, snapshot(1));
  writeAnvilCheckpoint(file, snapshot(2));
  assert.throws(() => writeAnvilCheckpoint(file, snapshot(3).slice(0, -10)));
  assert.equal(readFileSync(file, "utf8"), snapshot(2));
  assert.equal(readFileSync(`${file}.bak`, "utf8"), snapshot(1));
});

test("idle snapshots retain the last distinct backup", (t) => {
  const { file } = files(t);
  writeAnvilCheckpoint(file, snapshot(1));
  writeAnvilCheckpoint(file, snapshot(2));
  writeAnvilCheckpoint(file, snapshot(2));
  assert.equal(readFileSync(file, "utf8"), snapshot(2));
  assert.equal(readFileSync(`${file}.bak`, "utf8"), snapshot(1));
});

test("an interrupted staging file is ignored when the primary is intact", (t) => {
  const { file } = files(t);
  writeAnvilCheckpoint(file, snapshot(2));
  writeFileSync(`${file}.next`, '{"accounts":');
  assert.equal(prepareAnvilState(file), file);
  assert.equal(readFileSync(file, "utf8"), snapshot(2));
});

test("recovers a valid backup and preserves the corrupted original", (t) => {
  const { root, file } = files(t);
  writeAnvilCheckpoint(file, snapshot(1));
  writeAnvilCheckpoint(file, snapshot(2));
  writeFileSync(file, '{"broken":');
  assert.equal(prepareAnvilState(file, { log() {} }), file);
  assert.equal(readFileSync(file, "utf8"), snapshot(1));
  const original = readdirSync(root).find((name) => name.includes(".corrupt-"));
  assert.equal(readFileSync(join(root, original), "utf8"), '{"broken":');
});

test("incomplete history and missing/corrupt saved chains never trigger a reset", (t) => {
  const { file } = files(t);
  const incomplete = JSON.parse(snapshot());
  incomplete.transactions = [];
  assert.throws(() => decodeAnvilState(JSON.stringify(incomplete)), /missing transaction receipts/);
  assert.equal(prepareAnvilState(file), null);
  assert.throws(() => prepareAnvilState(file, { deploymentExists: true }), /missing/);
  writeFileSync(file, '{"accounts":');
  assert.throws(() => prepareAnvilState(file), /no valid backup/);
  assert.equal(readFileSync(file, "utf8"), '{"accounts":');
});

test("concurrent checkpoints coalesce and shutdown flushes one final snapshot", async (t) => {
  const { file } = files(t);
  let calls = 0;
  let finish;
  const persistence = createAnvilPersistence({
    file,
    call: async () => {
      if (++calls === 1)
        return new Promise((done) => {
          finish = done;
        });
      return snapshot(calls);
    },
  });
  const first = persistence.snapshot();
  assert.equal(persistence.snapshot(), first);
  const stopping = persistence.stop();
  finish(snapshot(1));
  await stopping;
  assert.equal(calls, 2);
  assert.equal(readFileSync(file, "utf8"), snapshot(2));
  assert.equal(readFileSync(`${file}.bak`, "utf8"), snapshot(1));
});

test("RPC failures leave the previous durable checkpoint unchanged", async (t) => {
  const { file } = files(t);
  writeAnvilCheckpoint(file, snapshot(1));
  const persistence = createAnvilPersistence({
    file,
    call: async () => {
      throw new Error("offline");
    },
  });
  await assert.rejects(persistence.snapshot(), /offline/);
  await persistence.stop({ flush: false });
  assert.equal(readFileSync(file, "utf8"), snapshot(1));
});
