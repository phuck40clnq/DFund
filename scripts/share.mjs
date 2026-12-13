import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseShareOrigin } from "./share-config.mjs";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(
    "DFund shared demo\n\nRun: node scripts/share.mjs [HTTPS origin]\nChange saved link: node scripts/share.mjs --change\n\nForward port 3001 in VS Code and select Port Visibility > Public.\nThe first run asks for its HTTPS address. Later runs reuse it.\nKeep this terminal and VS Code running. Press Ctrl+C to stop.",
  );
} else {
  try {
    if (Number(process.versions.node.split(".")[0]) < 24)
      throw new Error("Node.js 24 or newer is required.");
    for (const file of [
      "node_modules/typescript/bin/tsc",
      "apps/backend/node_modules/tsx/dist/cli.mjs",
      "apps/web/node_modules/vite/bin/vite.js",
    ]) {
      if (!existsSync(resolve(root, file)))
        throw new Error(
          "Project dependencies are missing. Run pnpm install from the project folder first.",
        );
    }
    const configFile = resolve(root, ".demo/share.json");
    let origin;
    if (args.length && args[0] !== "--change") {
      if (args.length !== 1) throw new Error("Supply one HTTPS origin or --change.");
      origin = parseShareOrigin(args[0]);
    } else if (args.length > 1) throw new Error("Use --change without additional arguments.");
    else if (!args.includes("--change") && existsSync(configFile)) {
      try {
        origin = parseShareOrigin(JSON.parse(readFileSync(configFile, "utf8")).origin);
      } catch {
        // Ask again if the saved URL is missing or invalid; never alter app data.
      }
    }
    if (!origin) {
      console.log(
        "\nDFund: share this computer with your teacher\n\n1. Stop any previous demo with Ctrl+C.\n2. In VS Code, open Ports > Forward a Port > enter 3001.\n3. Sign in if requested, then right-click 3001 > Port Visibility > Public.\n4. Copy the HTTPS Forwarded Address.\n\nOnly port 3001 needs forwarding. Leave this terminal open.\n",
      );
      if (!process.stdin.isTTY)
        throw new Error(
          "No saved link. Run this command in an interactive terminal, or supply the HTTPS origin as an argument.",
        );
      const input = createInterface({ input: process.stdin, output: process.stdout });
      try {
        while (!origin) {
          const answer = await input.question("Paste Forwarded Address, then press Enter: ");
          try {
            origin = parseShareOrigin(answer);
          } catch (error) {
            console.log(error.message);
          }
        }
      } finally {
        input.close();
      }
    }
    mkdirSync(resolve(root, ".demo"), { recursive: true });
    writeFileSync(configFile, JSON.stringify({ origin }, null, 2) + "\n", { mode: 0o600 });
    console.log(
      `\nSharing origin: ${origin}\nReusing this link next time. To replace it: node scripts/share.mjs --change\nBuilding and starting DFund...\n`,
    );
    process.argv = [process.execPath, resolve(root, "scripts/demo.mjs"), "--share", origin];
    await import("./demo.mjs");
  } catch (error) {
    console.error(`DFund could not start: ${error.message}`);
    process.exitCode = 1;
  }
}
