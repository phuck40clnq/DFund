import { closeDatabase } from "../src/db.js";
import { applyPendingDemoFunds } from "../src/demoFunds.js";

// plan-1112 S5, 08-demo.md §2 step 5: creates the demo funds that `pnpm demo:funds` asked for.
// It signs SharedFund transactions as seed accounts, so the server never runs it (R-74).
// `scripts/demo.mjs` runs it once, before the server starts: the local database (PGlite) takes one
// writer at a time. Every failure, opening the database included, ends in funds-status.json.
const result = await applyPendingDemoFunds((message) => console.log(message));
await closeDatabase().catch(() => undefined);
if (result === "failed") process.exitCode = 1;
