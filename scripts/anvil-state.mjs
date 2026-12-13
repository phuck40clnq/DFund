import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { gunzipSync } from "node:zlib";

/** Decode the RPC snapshot before any existing checkpoint is touched. */
export function decodeAnvilState(value) {
  let text = value;
  if (typeof text !== "string") throw new Error("Anvil returned an invalid state snapshot");
  if (text.startsWith("0x")) {
    let bytes = Buffer.from(text.slice(2), "hex");
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
    text = bytes.toString("utf8");
  }
  const state = JSON.parse(text);
  if (
    !state ||
    !state.accounts ||
    typeof state.accounts !== "object" ||
    Array.isArray(state.accounts) ||
    !state.block ||
    !Array.isArray(state.blocks) ||
    !Array.isArray(state.transactions)
  )
    throw new Error("Chain snapshot is missing accounts, block data or transaction history");
  const receipts = new Set(state.transactions.map((tx) => tx.info?.transaction_hash));
  for (const block of state.blocks) {
    if (!Array.isArray(block.transactions)) throw new Error("Chain snapshot has an invalid block");
    for (const item of block.transactions) {
      if (!item.transaction?.hash || !receipts.has(item.transaction.hash))
        throw new Error("Chain snapshot is missing transaction receipts");
    }
  }
  return { text, state };
}

function durableWrite(file, text) {
  const fd = openSync(file, "w", 0o600);
  try {
    writeFileSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** A crash during writing leaves the previous primary file intact. */
export function writeAnvilCheckpoint(file, value) {
  const { text, state } = decodeAnvilState(value);
  let previous;
  if (existsSync(file)) {
    // Never rotate a truncated primary over a valid backup.
    previous = decodeAnvilState(readFileSync(file, "utf8"));
  }
  // Idle demos should neither rewrite megabytes nor replace their last distinct backup.
  if (previous?.text === text && existsSync(`${file}.bak`)) return state;
  durableWrite(`${file}.next`, text);
  durableWrite(`${file}.bak.next`, previous?.text ?? text);
  renameSync(`${file}.bak.next`, `${file}.bak`);
  renameSync(`${file}.next`, file);
  return state;
}

/** Refuse a fresh chain when an existing saved chain cannot be read. */
export function prepareAnvilState(file, { deploymentExists = false, log = console.log } = {}) {
  if (!existsSync(file) && !existsSync(`${file}.bak`)) {
    if (deploymentExists)
      throw new Error(
        "Saved blockchain state is missing. Restore it before starting; existing data was not reset.",
      );
    return null;
  }
  try {
    decodeAnvilState(readFileSync(file, "utf8"));
    return file;
  } catch {
    let backup;
    try {
      backup = decodeAnvilState(readFileSync(`${file}.bak`, "utf8"));
    } catch {
      throw new Error(
        "Saved blockchain state is incomplete and no valid backup is available. Existing files were preserved; restore the snapshot before retrying share.cmd.",
      );
    }
    if (existsSync(file)) copyFileSync(file, `${file}.corrupt-${Date.now()}`);
    durableWrite(`${file}.next`, backup.text);
    renameSync(`${file}.next`, file);
    log(
      `Recovered the last complete blockchain checkpoint (block ${backup.state.best_block_number ?? backup.state.block.number}).`,
    );
    return file;
  }
}

export async function anvilRpc(url, method, params = []) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Anvil snapshot request failed (${response.status})`);
  const result = await response.json();
  if (result.error) throw new Error(result.error.message);
  return result.result;
}

/** Serialize checkpoints and flush after the backend stops accepting transactions. */
export function createAnvilPersistence({
  file,
  url,
  call = (method, params) => anvilRpc(url, method, params),
  intervalMs = 2000,
  onError = (error) => console.error(`Blockchain checkpoint failed: ${error.message}`),
}) {
  let pending = null;
  let timer;
  let stopped = false;
  const snapshot = () => {
    if (!pending) {
      pending = (async () => writeAnvilCheckpoint(file, await call("anvil_dumpState")))().finally(
        () => {
          pending = null;
        },
      );
    }
    return pending;
  };
  return {
    snapshot,
    start() {
      if (timer || stopped) return;
      timer = setInterval(() => {
        void snapshot().catch(onError);
      }, intervalMs);
    },
    async stop({ flush = true } = {}) {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      if (pending) {
        try {
          await pending;
        } catch (error) {
          onError(error);
        }
      }
      if (flush) await snapshot();
    },
  };
}
