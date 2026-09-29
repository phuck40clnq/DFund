import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

const root = resolve(import.meta.dirname, "..");
const demoDir = resolve(root, ".demo");
mkdirSync(demoDir, { recursive: true });
const windows = process.platform === "win32";
const anvilBinary = resolve(root, `.tools/foundry/anvil${windows ? ".exe" : ""}`);
const forgeBinary = resolve(root, `.tools/foundry/forge${windows ? ".exe" : ""}`);
const solcBinary = resolve(root, `.tools/solc${windows ? ".exe" : ""}`);
const anvil = existsSync(anvilBinary) ? anvilBinary : "anvil";
const forge = existsSync(forgeBinary) ? forgeBinary : "forge";
const pnpm = windows ? "pnpm.cmd" : "pnpm";
const children = [];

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
  child.isPnpm = command === pnpm;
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

async function stop() {
  for (const child of children.reverse()) {
    if (child.killed || child.exitCode !== null) continue;
    // Killing on Windows is a hard terminate, so give Anvil one --state-interval to flush the
    // latest blocks; otherwise PGlite keeps records of transactions the chain has forgotten.
    if (child.isAnvil) await new Promise((resolveWait) => setTimeout(resolveWait, 1500));
    if (windows && child.isPnpm && child.pid) {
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
  void stop().then(() => process.exit(0));
});
process.on("SIGTERM", () => {
  void stop().then(() => process.exit(0));
});

try {
  for (const port of [8545, 3001, ...(process.argv.includes("--smoke") ? [] : [5173])]) {
    await assertPortAvailable(port);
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
      "--state",
      resolve(demoDir, "anvil-state.json"),
      "--state-interval",
      "1",
    ],
    { env: { ...process.env, RUST_LOG: "error" } },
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
  // Forge builds incrementally, so this is instant when sources are unchanged and keeps the
  // artifacts from drifting behind contract edits.
  const forgeArgs = ["build", ...(existsSync(solcBinary) ? ["--use", solcBinary] : [])];
  await run(forge, forgeArgs, { cwd: resolve(root, "contracts") });
  await run(pnpm, ["--filter", "@dfund/backend", "deploy:local"]);
  const deployment = JSON.parse(readFileSync(resolve(root, "deployments/local.json"), "utf8"));
  const backend = start(pnpm, ["--filter", "@dfund/backend", "start"], {
    env: {
      ...process.env,
      DEMO_LOCAL: "1",
      RPC_URL: "http://127.0.0.1:8545",
      FACTORY_ADDRESS: deployment.factoryAddress,
      WEB_ORIGIN: "http://127.0.0.1:5173",
    },
  });
  await waitFor("http://127.0.0.1:3001/health", {}, backend);
  if (process.argv.includes("--smoke")) {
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
