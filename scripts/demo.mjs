import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { parseShareOrigin } from "./share-config.mjs";
import { anvilRpc, createAnvilPersistence, prepareAnvilState } from "./anvil-state.mjs";

const root = resolve(import.meta.dirname, "..");
for (const name of ["apps/backend/.env", "apps/web/.env"]) {
  const file = resolve(root, name);
  if (existsSync(file)) process.loadEnvFile(file);
}
const smoke = process.argv.includes("--smoke");
const shareIndex = process.argv.indexOf("--share");
const share = shareIndex !== -1;
let shareOrigin;
if (share) {
  try {
    if (smoke) throw new Error();
    shareOrigin = parseShareOrigin(process.argv[shareIndex + 1]);
  } catch {
    console.error("Usage: node scripts/demo.mjs --share https://YOUR-FORWARDED-ADDRESS");
    console.error("Forward port 3001 in VS Code, then paste its HTTPS origin here.");
    process.exit(1);
  }
}
const demoDir = resolve(root, ".demo");
mkdirSync(demoDir, { recursive: true });
const windows = process.platform === "win32";
const anvilBinary = resolve(root, `.tools/foundry/anvil${windows ? ".exe" : ""}`);
const forgeBinary = resolve(root, `.tools/foundry/forge${windows ? ".exe" : ""}`);
const solcBinary = resolve(root, `.tools/solc${windows ? ".exe" : ""}`);
const anvil = existsSync(anvilBinary) ? anvilBinary : "anvil";
const forge = existsSync(forgeBinary) ? forgeBinary : "forge";
const pnpm = windows ? "pnpm.cmd" : "pnpm";
const tsx = resolve(root, "apps/backend/node_modules/tsx/dist/cli.mjs");
const children = [];
let persistence;
let stopping;

async function assertPortAvailable(port) {
  await new Promise((resolveCheck, rejectCheck) => {
    const server = createServer();
    server.once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        rejectCheck(
          new Error(
            `Port ${port} is already in use, usually by a demo that is still running in another terminal. ` +
              `Run pnpm demo:stop, then pnpm demo again.`,
          ),
        );
      } else rejectCheck(error);
    });
    server.listen(port, "127.0.0.1", () => server.close(resolveCheck));
  });
}

function start(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: windows && command === pnpm,
    ...options,
  });
  child.stopTree = command === pnpm || (command === process.execPath && args[0] === tsx);
  children.push(child);
  child.on("error", (error) => console.error(`Cannot start ${command}: ${error.message}`));
  return child;
}

async function run(command, args, options = {}) {
  const child = start(command, args, options);
  const code = await new Promise((resolveCode, reject) => {
    child.once("error", reject);
    child.once("exit", resolveCode);
  });
  if (code !== 0) throw new Error(`${command} exited with code ${code}`);
}

// R-74: the server never signs SharedFund transactions. Demo funds asked for with
// `pnpm demo:funds` are created here, by a one-off process that exits before the server opens the
// local database (PGlite takes one writer at a time). 08-demo.md §2 step 5.
async function applyDemoFunds(env) {
  const seed = env.DEMO_SEED_DIR ?? resolve(demoDir, "seed");
  if (!existsSync(resolve(seed, "funds-request.json"))) return;
  if (existsSync(resolve(seed, "request.json"))) {
    console.log(
      "Demo funds wait for the demo dataset import. Restart the demo once it reports complete.",
    );
    return;
  }
  console.log("Creating the requested demo funds before the server starts (about 3 minutes).");
  try {
    await run(process.execPath, [tsx, "apps/backend/scripts/apply-demo-funds.ts"], { env });
  } catch (error) {
    // Ctrl+C stopped the step: stop the demo too instead of starting the server.
    if (stopping) throw error;
    console.error(
      `Demo funds failed: see ${relative(root, resolve(seed, "funds-status.json"))}. ` +
        "The demo starts without them.",
    );
  }
}

async function waitFor(url, options, child) {
  for (let i = 0; i < 120; i++) {
    if (child?.exitCode !== null) throw new Error(`Service stopped while waiting for ${url}`);
    try {
      const response = await fetch(url, options);
      if (response.ok) return;
    } catch (error) {
      if (i === 0) console.log(`Waiting for ${url}: ${error.message}`);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function stop() {
  stopping ??= stopServices();
  return stopping;
}
async function stopServices() {
  for (const child of [...children].reverse()) {
    if (child.isAnvil && persistence) {
      try {
        await persistence.stop({ flush: !child.killed && child.exitCode === null });
      } catch (error) {
        console.error(
          `Final blockchain checkpoint failed; the last complete file is preserved: ${error.message}`,
        );
        process.exitCode = 1;
      }
    }
    if (child.killed || child.exitCode !== null) continue;
    if (windows && child.stopTree && child.pid) {
      await new Promise((resolveStop) => {
        const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
        });
        killer.once("exit", resolveStop);
        killer.once("error", resolveStop);
      });
    } else child.kill();
  }
}
process.on("SIGINT", () => {
  void stop().then(() => process.exit(process.exitCode ?? 0));
});
process.on("SIGTERM", () => {
  void stop().then(() => process.exit(process.exitCode ?? 0));
});

try {
  for (const port of [8545, 3001, ...(smoke || share ? [] : [5173])]) {
    await assertPortAvailable(port);
  }
  const stateFile = resolve(demoDir, "anvil-state.json");
  const loadState = prepareAnvilState(stateFile, {
    deploymentExists: existsSync(resolve(root, "deployments/local.json")),
  });
  if (share) {
    const tsc = resolve(root, "node_modules/typescript/bin/tsc");
    await run(process.execPath, [tsc, "-p", "packages/shared/tsconfig.build.json"]);
    await run(process.execPath, [tsc, "-b", "apps/web"]);
    await run(
      process.execPath,
      [resolve(root, "apps/web/node_modules/vite/bin/vite.js"), "build"],
      {
        cwd: resolve(root, "apps/web"),
        env: { ...process.env, VITE_DEMO_LOCAL: "1", VITE_API_URL: "", VITE_RPC_URL: "/rpc" },
      },
    );
  }
  const anvilProcess = start(
    anvil,
    [
      "--quiet",
      "--host",
      "127.0.0.1",
      "--port",
      "8545",
      "--chain-id",
      "31337",
      "--mnemonic",
      "test test test test test test test test test test test junk",
      "--balance",
      "1000",
      ...(loadState ? ["--load-state", loadState] : []),
    ],
    {
      env: { ...process.env, RUST_LOG: "error" },
      // Keep Windows Ctrl+C in the parent until the final RPC checkpoint is durable.
      detached: windows,
      windowsHide: true,
    },
  );
  anvilProcess.isAnvil = true;
  await waitFor(
    "http://127.0.0.1:8545",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
    },
    anvilProcess,
  );
  if (anvilProcess.exitCode !== null) throw new Error("Anvil stopped during startup");
  // A loaded state resumes at the time it was saved, so after any restart the chain would run
  // behind the wall clock. Countdowns and "Ready to execute" use the wall clock (plan-1112 R-81),
  // so move the chain clock to now before anything else runs.
  if (loadState) {
    const latest = await anvilRpc("http://127.0.0.1:8545", "eth_getBlockByNumber", [
      "latest",
      false,
    ]);
    const now = Math.floor(Date.now() / 1000);
    if (Number(latest.timestamp) < now) {
      await anvilRpc("http://127.0.0.1:8545", "evm_setTime", [now]);
      await anvilRpc("http://127.0.0.1:8545", "evm_mine");
      console.log(
        `Chain clock moved forward ${Math.round((now - Number(latest.timestamp)) / 60)} min to now.`,
      );
    }
  }
  persistence = createAnvilPersistence({ file: stateFile, url: "http://127.0.0.1:8545" });
  await persistence.snapshot();
  persistence.start();
  // Forge builds incrementally, so this is instant when sources are unchanged and keeps the
  // artifacts from drifting behind contract edits.
  const forgeArgs = ["build", ...(existsSync(solcBinary) ? ["--use", solcBinary] : [])];
  await run(forge, forgeArgs, { cwd: resolve(root, "contracts") });
  if (share) await run(process.execPath, [tsx, "apps/backend/scripts/deploy-local.ts"]);
  else await run(pnpm, ["--filter", "@dfund/backend", "deploy:local"]);
  const deployment = JSON.parse(readFileSync(resolve(root, "deployments/local.json"), "utf8"));
  const backendEnv = {
    ...process.env,
    DEMO_LOCAL: "1",
    NODE_ENV: share ? "production" : smoke ? "test" : "development",
    RPC_URL: "http://127.0.0.1:8545",
    FACTORY_ADDRESS: deployment.factoryAddress,
    ...(deployment.sharedFactoryAddress
      ? { SHARED_FACTORY_ADDRESS: deployment.sharedFactoryAddress }
      : {}),
    WEB_ORIGIN: share ? shareOrigin : "http://127.0.0.1:5173",
    ...(share
      ? {
          SERVE_WEB: "1",
          DEMO_SHARE: "1",
          PORT: "3001",
          HOST: "127.0.0.1",
          RELAYER_PRIVATE_KEY: "",
        }
      : {}),
  };
  await applyDemoFunds(backendEnv);
  const backend = start(
    share ? process.execPath : pnpm,
    share ? [tsx, "src/bootstrap.ts"] : ["--filter", "@dfund/backend", "start"],
    {
      ...(share ? { cwd: resolve(root, "apps/backend") } : {}),
      env: backendEnv,
    },
  );
  await waitFor("http://127.0.0.1:3001/health", {}, backend);
  if (share) {
    console.log(
      `\nDFund shared demo is ready: ${shareOrigin}\nForward only port 3001 and keep VS Code and this terminal running.\nPress Ctrl+C to stop.\n`,
    );
    await new Promise((resolveExit) => {
      for (const child of [anvilProcess, backend]) child.once("exit", resolveExit);
    });
  } else if (smoke) {
    await run(pnpm, ["--filter", "@dfund/backend", "smoke:local"]);
  } else {
    const web = start(
      pnpm,
      ["--filter", "@dfund/web", "dev", "--host", "127.0.0.1", "--strictPort"],
      {
        env: {
          ...process.env,
          VITE_DEMO_LOCAL: "1",
          VITE_RPC_URL: "http://127.0.0.1:8545",
          VITE_API_URL: "http://127.0.0.1:3001",
        },
      },
    );
    await waitFor("http://127.0.0.1:5173", {}, web);
    console.log(
      "\nDFund demo is ready: http://127.0.0.1:5173\nPress Ctrl+C to stop all services.\n",
    );
    await new Promise((resolveExit) => {
      for (const child of [anvilProcess, backend, web]) child.once("exit", resolveExit);
    });
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await stop();
}
