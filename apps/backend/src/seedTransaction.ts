import { keccak256, type Hex } from "viem";
import type { QueryClient } from "./db.js";

export async function seedTransaction<T extends { status: string }>(options: {
  sql: QueryClient;
  batchId: string;
  operation: string;
  sign: () => Promise<Hex>;
  receipt: (hash: Hex) => Promise<T>;
  broadcast: (raw: Hex) => Promise<unknown>;
  find: (hash: Hex) => Promise<unknown>;
  wait: (hash: Hex) => Promise<T>;
}): Promise<T> {
  const saved = await options.sql.query<{ transaction_hash: Hex; raw_transaction: Hex }>(
    "SELECT transaction_hash,raw_transaction FROM demo_seed_operations WHERE batch_id=$1 AND operation=$2",
    [options.batchId, options.operation],
  );
  let record = saved.rows[0];
  if (!record) {
    const raw = await options.sign();
    record = { transaction_hash: keccak256(raw), raw_transaction: raw };
    await options.sql.query(
      "INSERT INTO demo_seed_operations(batch_id,operation,transaction_hash,raw_transaction) VALUES($1,$2,$3,$4)",
      [options.batchId, options.operation, record.transaction_hash, record.raw_transaction],
    );
  }
  let receipt: T;
  try {
    receipt = await options.receipt(record.transaction_hash);
  } catch {
    try {
      await options.broadcast(record.raw_transaction);
    } catch {
      await options.find(record.transaction_hash);
    }
    receipt = await options.wait(record.transaction_hash);
  }
  if (receipt.status !== "success")
    throw new Error(`Seed transaction reverted: ${options.operation}`);
  return receipt;
}
