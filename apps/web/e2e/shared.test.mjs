// Browser check of the SharedFund screens (docs/plan-1112/05-app.md §8.2) against a local stack.
// Needs: the web app at UI_BASE, the API at API_BASE, Anvil at RPC_URL, and the deployment file at
// LOCAL_DEPLOYMENT_FILE. Registers new accounts and creates a new fund; never resets data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { foundry } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { BASE, clickText, expectAuditPassed, fill, launchBrowser, waitText } from "./helpers.mjs";
import { deriveKeys, newSalt, sealWallet } from "../src/walletCrypto.ts";

const API = process.env.API_BASE ?? "http://127.0.0.1:3001";
const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const deployment = JSON.parse(readFileSync(process.env.LOCAL_DEPLOYMENT_FILE, "utf8"));
const transport = http(RPC);
const chainClient = createPublicClient({ chain: foundry, transport });
const factoryAbi = parseAbi([
  "function createFund(string name,address[] members,uint256 threshold,uint256 votingDuration,(uint32 largeSpendBps,uint32 largeThreshold,uint32 timelock,uint32 vetoThreshold) policy) returns (address fund)",
  "event FundCreated(address indexed fund,address indexed creator,string name)",
]);
const fundAbi = parseAbi([
  "function vote(uint256 id,bool approve)",
  "function previewExit(address) view returns (uint256)",
  "function commonPool() view returns (uint256)",
]);
// The old fund (CommunityFund), for R-73 on the old proposal page.
const legacyFundAbi = parseAbi([
  "function createProposal(uint8 kind,address target,uint256 value,string description) returns (uint256 id)",
]);
const password = "Shared fund 123!";
const stamp = Date.now() % 1_000_000;

// Member B: registered the way the browser does it, so this script holds B's key.
const bKey = generatePrivateKey();
const b = privateKeyToAccount(bKey);
async function post(path, body) {
  const response = await fetch(API + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: new URL(BASE).origin },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, 200, `${path}: ${text}`);
  return JSON.parse(text);
}
const challenge = await post("/auth/challenge", {
  purpose: "register",
  username: `member_b_${stamp}`,
  address: b.address,
});
const salt = newSalt();
const keys = await deriveKeys(password, salt);
await post("/auth/register", {
  username: `member_b_${stamp}`,
  address: b.address,
  salt,
  authKey: keys.authKey,
  wallet: sealWallet(bKey, b.address, keys.encKey),
  signature: await b.signMessage({ message: challenge.message }),
});
await chainClient.request({ method: "anvil_setBalance", params: [b.address, "0xde0b6b3a7640000"] });
const bWallet = createWalletClient({ account: b, chain: foundry, transport });
const mined = (hash) => chainClient.waitForTransactionReceipt({ hash });

const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE);
  await clickText(page, "button", "Create an account");
  const username = `member_a_${stamp}`;
  await page.type("#username", username);
  await page.type("#password", password);
  await page.type("#confirmation", password);
  await clickText(page, "button", "Create account");
  await waitText(page, "Workspace");
  const me = await page.evaluate(
    async (api) => (await (await fetch(`${api}/me`, { credentials: "include" })).json()).user,
    API,
  );
  assert.equal(me.keySeenByServer, false);
  const a = me.address;

  // A fund with A and B, both approvals needed, a one-minute wait; B creates it and gives A test tokens.
  const created = await mined(
    await bWallet.writeContract({
      address: deployment.sharedFactoryAddress,
      abi: factoryAbi,
      functionName: "createFund",
      args: [
        `UI check ${stamp}`,
        [a, b.address],
        2n,
        3600n,
        { largeSpendBps: 0, largeThreshold: 0, timelock: 60, vetoThreshold: 0 },
      ],
    }),
  );
  const fund = `0x${created.logs.find((log) => log.address.toLowerCase() === deployment.sharedFactoryAddress.toLowerCase()).topics[1].slice(26)}`;
  // Navigate inside the app, as a user would: a full reload would drop the opened key (R-68).
  const go = (path) =>
    page.evaluate((target) => {
      history.pushState({}, "", target);
      dispatchEvent(new PopStateEvent("popstate"));
    }, path);
  await go(`/fund/${fund}`);
  await waitText(page, "Money in the fund");
  await waitText(page, "Common pool (donations)");
  // Scene 1: get test tokens from the page (the local token is credited by the server's issuer).
  await clickText(page, "button", "Add token");
  await page.select(".wallet-token-panel select", "250");
  await clickText(page, "button", "Add tokens");
  await waitText(page, "Test tokens added to your wallet.");

  await fill(page, "Contribution ($)", "100");
  await clickText(page, "button", "Contribute");
  await waitText(page, "Ownership units you receive");
  await clickText(page, "button", "Sign and contribute");
  await waitText(page, "Contributed $100");

  await fill(page, "Donation ($)", "50");
  await clickText(page, "button", "Donate");
  await waitText(page, "I understand: a donation is a gift");
  const confirmDisabled = await page.$$eval(
    ".modal button",
    (buttons) =>
      buttons.find((button) => button.textContent.trim() === "Sign and donate")?.disabled,
  );
  assert.equal(confirmDisabled, true, "donation needs the R-72 tick first");
  await page.click(".modal .acknowledge input");
  await clickText(page, "button", "Sign and donate");
  await waitText(page, "Donated $50");
  assert.equal(
    await chainClient.readContract({ address: fund, abi: fundAbi, functionName: "commonPool" }),
    50_000_000n,
  );
  const preview = await chainClient.readContract({
    address: fund,
    abi: fundAbi,
    functionName: "previewExit",
    args: [a],
  });
  await waitText(page, `If you leave now, you receive`);
  assert.equal(preview, 100_000_000n);

  await clickText(page, "button", "New proposal");
  await fill(page, "Recipient wallet", b.address);
  // R-73: B approves payments too, so the form flags it (a signal, not proof).
  await waitText(page, "The recipient is an approving member.");
  await fill(page, "Amount ($)", "30");
  await fill(page, "Description", "Snacks for the meeting");
  await clickText(page, "button", "Create proposal");
  await waitText(page, "Approvals needed");
  await clickText(page, "button", "Sign and create");
  await waitText(page, "Approve proposal #0 now?");
  await clickText(page, "button", "Approve now");
  await waitText(page, "Proposal #0 created.");

  await mined(
    await bWallet.writeContract({
      address: fund,
      abi: fundAbi,
      functionName: "vote",
      args: [0n, true],
    }),
  );
  await go(`/fund/${fund}/proposal/0`);
  await waitText(page, "Waiting");
  await waitText(page, "until it can be executed");
  // No transaction is sent while we wait: the page must switch by the wall clock (R-81).
  await page.waitForFunction(() => document.body.innerText.includes("Ready to execute"), {
    timeout: 120_000,
  });
  await clickText(page, "button", "Execute");
  await clickText(page, "button", "Sign and execute");
  await waitText(page, "Proposal #0 was executed.");
  assert.equal(
    await chainClient.readContract({ address: fund, abi: fundAbi, functionName: "commonPool" }),
    20_000_000n,
    "the payment comes out of donations first",
  );

  // B6: the SharedFund checks replay this fund's events and token transfers in the browser.
  await go(`/audit/${fund}`);
  await expectAuditPassed(page);
  await go("/notifications");
  await waitText(page, "Notifications");
  await go("/account");
  await waitText(page, "Export private key");

  // R-73 on an old fund: a spend to B, an approving member, carries the note on the proposal page and
  // in the vote confirmation; a spend to an outside wallet does not.
  const legacy = await mined(
    await bWallet.writeContract({
      address: deployment.factoryAddress,
      abi: factoryAbi,
      functionName: "createFund",
      args: [
        `Old UI check ${stamp}`,
        [a, b.address],
        2n,
        3600n,
        { largeSpendBps: 0, largeThreshold: 0, timelock: 0, vetoThreshold: 0 },
      ],
    }),
  );
  const oldFund = `0x${legacy.logs.find((log) => log.address.toLowerCase() === deployment.factoryAddress.toLowerCase()).topics[1].slice(26)}`;
  for (const [target, description] of [
    [privateKeyToAccount(generatePrivateKey()).address, "Printing at the copy shop"],
    [b.address, "Pay back B for snacks"],
  ])
    await mined(
      await bWallet.writeContract({
        address: oldFund,
        abi: legacyFundAbi,
        functionName: "createProposal",
        args: [0, target, 10_000_000n, description],
      }),
    );
  await go(`/fund/${oldFund}/proposal/0`);
  await waitText(page, "Printing at the copy shop");
  await waitText(page, "Approver votes");
  assert.equal(
    await page.evaluate(() =>
      document.body.innerText.includes("The recipient is an approving member."),
    ),
    false,
    "no note for an outside recipient",
  );
  await go(`/fund/${oldFund}/proposal/1`);
  await waitText(page, "Pay back B for snacks");
  await waitText(page, "The recipient is an approving member.");
  await clickText(page, "button", "Approve");
  await page.waitForSelector(".modal");
  assert.match(
    await page.$eval(".modal .review-grid", (grid) => grid.innerText),
    /Note\s+The recipient is an approving member\./,
  );
  await clickText(page, ".modal button", "Cancel");

  assert.deepEqual(errors, []);
  console.log("SharedFund browser checks passed.");
} catch (error) {
  const [page] = (await browser.pages()).slice(-1);
  if (page) {
    console.error("Page URL:", page.url());
    console.error((await page.evaluate(() => document.body.innerText)).slice(0, 3000));
    if (process.env.FAIL_SCREENSHOT)
      await page.screenshot({ path: process.env.FAIL_SCREENSHOT, fullPage: true });
  }
  throw error;
} finally {
  await browser.close();
}
