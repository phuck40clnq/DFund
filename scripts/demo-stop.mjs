import { execFileSync } from "node:child_process";

// Stops a demo left running in another terminal (or after a crash) that still holds its ports.
// Only anvil and node processes are stopped, so an unrelated app on the same port is left alone.
const ports = [8545, 3001, 5173];
const windows = process.platform === "win32";
const allowed = windows ? ["anvil.exe", "node.exe"] : ["anvil", "node"];

function listeners() {
  const found = new Map();
  if (windows) {
    const output = execFileSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8" });
    for (const line of output.split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/);
      if (parts[3] !== "LISTENING") continue;
      const port = Number(parts[1]?.split(":").pop());
      if (ports.includes(port)) found.set(Number(parts[4]), port);
    }
  } else {
    for (const port of ports) {
      try {
        const output = execFileSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"], {
          encoding: "utf8",
        });
        for (const pid of output.split(/\s+/).filter(Boolean)) found.set(Number(pid), port);
      } catch {
        /* nothing listening */
      }
    }
  }
  return found;
}

function processName(pid) {
  try {
    if (windows) {
      const row = execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], {
        encoding: "utf8",
      });
      return row.split(",")[0]?.replaceAll('"', "").trim().toLowerCase() ?? "";
    }
    return execFileSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" })
      .trim()
      .split("/")
      .pop();
  } catch {
    return "";
  }
}

const found = listeners();
if (!found.size) {
  console.log("No demo services are running on ports 8545, 3001 or 5173.");
  process.exit(0);
}
for (const [pid, port] of found) {
  const name = processName(pid);
  // Empty name: the process already exited, e.g. taken down with an earlier process tree.
  if (!name) continue;
  if (!allowed.includes(name)) {
    console.warn(`Port ${port} is used by ${name} (PID ${pid}); not stopping it.`);
    continue;
  }
  try {
    if (windows) execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(pid, "SIGTERM");
    console.log(`Stopped ${name} on port ${port} (PID ${pid}).`);
  } catch {
    /* judged by the port check below */
  }
}
await new Promise((resolveWait) => setTimeout(resolveWait, 500));
const remaining = listeners();
if (remaining.size) {
  console.error(`Still in use: ports ${[...new Set(remaining.values())].join(", ")}.`);
  process.exitCode = 1;
}
