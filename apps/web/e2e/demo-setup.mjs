// Builds the prepared data of docs/plan-1112/08-demo.md §2 through the app, like a person would.
//   node e2e/demo-setup.mjs funds    steps 2–4: register demo_a, demo_b, demo_c; A creates QD1, QD2;
//                                    A, B, C contribute 400, 400, 200 to QD1
//   pnpm demo:funds demo_a, then restart the demo (step 5, seed accounts)
//   node e2e/demo-setup.mjs propose  step 6: A proposes 900 to the seed recipient; A and B approve
//   node e2e/demo-setup.mjs check    08-demo.md §3 items 8–9, as A and C see them in the app
// Keys are made in the browser (A2), so the server never sees them. Passwords are generated once
// and kept in .demo/demo-accounts.json, which git ignores. Never commit or show that file.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, clickText, field, fill, launchBrowser, waitText } from "./helpers.mjs";

const root = resolve(import.meta.dirname, "../../..");
const passwordsFile = resolve(root, ".demo/demo-accounts.json");
const step = process.argv[2];
if (!["funds", "propose", "check"].includes(step)) {
  console.error("Usage: node e2e/demo-setup.mjs funds|propose|check");
  process.exit(1);
}
const passwords = existsSync(passwordsFile) ? JSON.parse(readFileSync(passwordsFile, "utf8")) : {};
for (const name of ["demo_a", "demo_b", "demo_c"])
  passwords[name] ??= `Demo ${randomBytes(9).toString("base64url")}`;
writeFileSync(passwordsFile, JSON.stringify(passwords, null, 2) + "\n", { mode: 0o600 });
const stateFile = resolve(root, ".demo/demo-setup.json");

const browser = await launchBrowser();
const errors = [];
async function session(username) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`${username}: ${error.message}`));
  await page.setViewport({ width: 1366, height: 900 });
  await page.goto(BASE);
  await page.waitForSelector("#username");
  const password = passwords[username];
  // The form keeps what was typed when it switches mode, so clear each field before typing.
  const type = async (selector, value) => {
    await page.click(selector);
    await page.keyboard.down("Control");
    await page.keyboard.press("A");
    await page.keyboard.up("Control");
    await page.keyboard.press("Backspace");
    await page.type(selector, value);
    const typed = await page.$eval(selector, (input) => input.value);
    assert.equal(typed, value, `${selector} holds exactly what was typed`);
  };
  // Sign in; register only when the account does not exist yet, so a rerun resumes.
  await type("#username", username);
  await type("#password", password);
  await clickText(page, "button", "Sign in");
  const signedIn = await page.waitForFunction(
    () =>
      document.querySelector(".workspace-sidebar")
        ? "yes"
        : document.body.innerText.includes("Incorrect username or password")
          ? "no"
          : "",
    { timeout: 30_000 },
  );
  if ((await signedIn.jsonValue()) === "no") {
    assert.equal(step, "funds", `${username} is not registered; run the funds step first`);
    await clickText(page, "button", "Create an account");
    await type("#username", username);
    await type("#password", password);
    await type("#confirmation", password);
    await clickText(page, "button", "Create account");
  }
  await page.waitForSelector(".workspace-sidebar", { timeout: 60_000 });
  return { page, username, password };
}
/** Opens a page by URL. A reload forgets the opened key, so signing asks for the password. */
const open = async ({ page }, path, text) => {
  await page.bringToFront();
  await page.goto(new URL(path, BASE).href);
  if (text) await waitText(page, text);
};
async function sign({ page, password }, label) {
  await clickText(page, ".modal button", label);
  const unlock = await page
    .waitForSelector("#unlock-password", { timeout: 4000 })
    .catch(() => null);
  if (unlock) {
    await unlock.type(password);
    await clickText(page, "button", "Unlock");
  }
}
async function contribute(person, fund, amount) {
  await open(person, `/fund/${fund}`, "Money in the fund");
  await clickText(person.page, "button", "Add token");
  await person.page.select(".wallet-token-panel select", "500");
  await clickText(person.page, "button", "Add tokens");
  await waitText(person.page, "Test tokens added to your wallet.");
  await fill(person.page, "Contribution ($)", String(amount));
  await clickText(person.page, "button", "Contribute");
  await sign(person, "Sign and contribute");
  await waitText(person.page, `Contributed $${amount}`);
}

try {
  if (step === "funds") {
    const [a, b, c] = [await session("demo_a"), await session("demo_b"), await session("demo_c")];
    // Progress is saved after each step, so a rerun resumes instead of making a second fund.
    const progress = existsSync(stateFile)
      ? JSON.parse(readFileSync(stateFile, "utf8"))
      : { funds: {}, contributed: [] };
    const save = () => writeFileSync(stateFile, JSON.stringify(progress, null, 2) + "\n");
    const funds = progress.funds;
    for (const [code, theme, name, description] of [
      [
        "qd1",
        "friends",
        "Quỹ cà phê thứ Bảy",
        "Cà phê sáng thứ Bảy và buổi gặp cuối tháng của nhóm.",
      ],
      [
        "qd2",
        "charity",
        "Áo ấm mùa đông",
        "Gom tiền mua áo ấm cho các em nhỏ vùng cao mùa đông này.",
      ],
    ]) {
      if (funds[code]) continue;
      await open(a, "/", "Create fund");
      await clickText(a.page, "a", "Create fund");
      await a.page.click(`.theme-choice[data-theme="${theme}"]`);
      await fill(a.page, "Name", name);
      await fill(a.page, "Description", description);
      await clickText(a.page, "button", "Create");
      await waitText(a.page, "Draft saved.");
      const link = await a.page.waitForFunction(
        (title) =>
          [...document.querySelectorAll('a[href^="/draft/"]')].find((el) =>
            el.textContent.includes(title),
          ),
        {},
        name,
      );
      await link.asElement().click();
      await waitText(a.page, "Activate fund");
      const draftPath = new URL(a.page.url()).pathname;
      for (const person of [b, c]) {
        const seen = await a.page.$$eval("input.invite-link", (inputs) =>
          inputs.map((i) => i.value),
        );
        await clickText(a.page, "button", "Invite");
        const fresh = await a.page.waitForFunction(
          (old) =>
            [...document.querySelectorAll("input.invite-link")]
              .map((input) => input.value)
              .find((value) => !old.includes(value)),
          {},
          seen,
        );
        const url = await fresh.jsonValue();
        await person.page.bringToFront();
        await person.page.goto(url);
        await clickText(person.page, "button", "Join fund");
        await waitText(person.page, "Joined.");
      }
      console.log(`${code}: approvers joined; setting the rules`);
      await open(a, draftPath, "Suggested rules");
      await (await field(a.page, "Suggested rules", "select")).select("demo");
      console.log(`${code}: preset chosen`);
      await clickText(a.page, "summary", "Advanced rules");
      await clickText(a.page, "button", "Save advanced rules");
      await waitText(a.page, "Activate fund");
      await a.page.waitForFunction(() => !document.body.innerText.includes("Save rule changes"));
      console.log(`${code}: rules saved; activating`);
      await clickText(a.page, "button", "Activate fund");
      await sign(a, "Sign and activate");
      await a.page.waitForFunction(() => location.pathname.startsWith("/fund/"), {
        timeout: 90_000,
      });
      funds[code] = new URL(a.page.url()).pathname.split("/").at(-1);
      save();
      console.log(`${code}: ${name} ${funds[code]}`);
    }
    for (const [person, amount] of [
      [a, 400],
      [b, 400],
      [c, 200],
    ]) {
      if (progress.contributed.includes(person.username)) continue;
      await contribute(person, funds.qd1, amount);
      progress.contributed.push(person.username);
      save();
      console.log(`${person.username} contributed ${amount}`);
    }
    console.log("Steps 2–4 done. Next: pnpm demo:funds demo_a, then restart the demo.");
  } else if (step === "check") {
    const { funds } = JSON.parse(readFileSync(stateFile, "utf8"));
    const [a, c] = [await session("demo_a"), await session("demo_c")];
    const text = (person) => person.page.evaluate(() => document.body.innerText);
    await open(a, `/fund/${funds.qd1}/proposal/0`, "Ready to execute");
    console.log("OK  QD1: the 900 payment shows Ready to execute");
    await open(c, `/fund/${funds.qd1}`, "If you leave now, you receive");
    await c.page.waitForFunction(() =>
      /If you leave now, you receive\s*\$200/.test(document.body.innerText),
    );
    assert.match(await text(c), /Open proposals\s*1/);
    console.log("OK  QD1: C's share is $200; one open proposal");
    await open(a, `/fund/${funds.qd2}`, "Common pool (donations)");
    await a.page.waitForFunction(() =>
      /Common pool \(donations\)\s*\$5,?000/.test(document.body.innerText),
    );
    assert.match(await text(a), /Open proposals\s*0/);
    console.log("OK  QD2: common pool $5,000; no open proposals");
  } else {
    const { funds } = JSON.parse(readFileSync(stateFile, "utf8"));
    const status = JSON.parse(readFileSync(resolve(root, ".demo/seed/funds-status.json"), "utf8"));
    assert.equal(status.stage, "complete", "Run pnpm demo:funds and restart the demo first");
    const [a, b] = [await session("demo_a"), await session("demo_b")];
    await open(a, `/fund/${funds.qd1}`, "Money in the fund");
    await clickText(a.page, "button", "New proposal");
    await fill(a.page, "Recipient wallet", status.qd1Recipient.address);
    await fill(a.page, "Amount ($)", "900");
    await fill(a.page, "Description", "Trả tiền quán buổi gặp cuối tháng");
    await clickText(a.page, "button", "Create proposal");
    await sign(a, "Sign and create");
    await clickText(a.page, ".modal button", "Approve now");
    const created = await a.page.waitForFunction(
      () => document.body.innerText.match(/Proposal #(\d+) created\./)?.[1],
      { timeout: 60_000 },
    );
    const id = await created.jsonValue();
    await open(b, `/fund/${funds.qd1}/proposal/${id}`, "Approve");
    await clickText(b.page, "button", "Approve");
    await sign(b, "Sign and approve");
    await waitText(b.page, "Waiting");
    console.log(`QD1 proposal #${id}: approved by A and B; ready to execute in 2 minutes.`);
  }
  if (errors.length) console.warn("Page errors:", errors);
} catch (error) {
  for (const context of browser.browserContexts())
    for (const page of await context.pages()) {
      if (page.url() === "about:blank") continue;
      console.error(`--- ${page.url()}`);
      console.error((await page.evaluate(() => document.body.innerText)).slice(0, 1500));
    }
  throw error;
} finally {
  await browser.close();
}
