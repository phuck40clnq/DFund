// Additive workflow check against a running demo/shared HTTPS origin. Never resets data.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  BASE,
  launchBrowser,
  waitText,
  clickText,
  expectAuditPassed,
  field,
  fill,
  assertLayout,
} from "./helpers.mjs";

const shots = resolve(import.meta.dirname, "../../../.demo/screens-v2", String(Date.now()));
mkdirSync(shots, { recursive: true });
const browser = await launchBrowser();
const accounts = [];
const errors = [];
const password = "Workflow check 123!";
const suffix = Date.now().toString(36);
async function open(page, path, text) {
  await page.bringToFront();
  await page.goto(new URL(path, BASE).href);
  if (text) await waitText(page, text);
}
async function register(role) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`${role}: ${error.message}`));
  await page.setViewport({ width: 1366, height: 900 });
  const username = `${role}_${suffix}_workflow_check`.slice(0, 30);
  await open(page, "/", "Sign in");
  await clickText(page, "button", "Create an account");
  await page.type("#username", username);
  await page.type("#password", password);
  await page.type("#confirmation", password);
  await clickText(page, "button", "Create account");
  await waitText(page, "Workspace");
  await waitText(page, username);
  const account = { context, page, username };
  accounts.push(account);
  return account;
}
async function confirm(page, label, unlock = false) {
  await page.waitForSelector(".modal");
  const viewport = page.viewport();
  const confirmation = Date.now();
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewport({ width, height: 900 });
    await assertLayout(page);
    await page.screenshot({
      path: resolve(shots, `confirmation-${confirmation}-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewport(viewport);
  await clickText(page, ".modal button", label);
  if (unlock) {
    await page.waitForSelector("#unlock-password");
    await page.type("#unlock-password", password);
    await clickText(page, "button", "Unlock");
  }
}
async function layoutShots(page, name) {
  await page.bringToFront();
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewport({ width, height: 900 });
    await assertLayout(page);
    await page.screenshot({ path: resolve(shots, `${name}-${width}.png`), fullPage: true });
    const account = await page.$(".account-menu > summary");
    if (account) {
      await account.click();
      const wallet = await page.$(".account .address-details > summary");
      await wallet.click();
      await assertLayout(page);
      await page.screenshot({
        path: resolve(shots, `${name}-wallet-${width}.png`),
        fullPage: true,
      });
      await wallet.click();
      await account.click();
    }
  }
  await page.setViewport({ width: 1366, height: 900 });
}
try {
  const owner = await register("owner");
  const approver = await register("approver");
  const member = await register("member");
  const page = owner.page;
  const orgName = `Learning community ${suffix}`;
  await open(page, "/organizations", "Organizations");
  await clickText(page, "summary", "Create");
  await fill(page, "Name", orgName);
  await fill(page, "Purpose", "Shared workshops and learning materials");
  await clickText(page, "button", "Create organization");
  await waitText(page, "Invite member");
  const orgPath = new URL(page.url()).pathname;
  await clickText(page, "button", "Invite member");
  const invite = await page.waitForSelector('input[aria-label="Invitation link"]');
  await member.page.goto(await invite.evaluate((element) => element.value));
  await clickText(member.page, "button", "Accept invitation");
  await waitText(member.page, orgName);
  await clickText(member.page, "a", "View funds");
  await member.page.waitForSelector(".workspace-fund-scope a[href^='/organizations/']");
  assert.equal(await member.page.$(".workspace-create"), null);

  await clickText(page, "a", "View funds");
  await clickText(page, "a", "Create fund");
  // The rules answer starts at Friends rules (plan 05-app SC-02 step 2). Only Club funds have the
  // funding requests this workflow submits, so the creator picks Club rules.
  const clubRules = await page.waitForFunction(() =>
    [...document.querySelectorAll('input[name="template"]')].find((input) =>
      input.closest("label")?.textContent.includes("(Club rules)"),
    ),
  );
  await clubRules.asElement().click();
  assert.equal(await clubRules.evaluate((input) => input.checked), true);
  const fundName = `Workshop resources and community learning fund ${suffix}`;
  await fill(page, "Name", fundName);
  await fill(page, "Description", "Support practical workshops with books and printed materials.");
  await clickText(page, "button", "Create");
  await waitText(page, "Draft saved.");
  assert.equal(new URL(page.url()).searchParams.get("organization"), orgPath.split("/").at(-1));
  const draftLink = await page.waitForFunction(
    (name) =>
      [...document.querySelectorAll('a[href^="/draft/"]')].find((link) =>
        link.textContent.includes(name),
      ),
    {},
    fundName,
  );
  await draftLink.asElement().click();
  await waitText(page, "Activate fund");
  const draftPath = new URL(page.url()).pathname;
  await clickText(page, "button", "Invite");
  const approverInvite = await page.waitForSelector("input.invite-link");
  await approver.page.goto(await approverInvite.evaluate((element) => element.value));
  await clickText(approver.page, "button", "Join fund");
  await waitText(approver.page, "Joined.");
  // Reload setup to pick up accepted invitations and exercise password unlock.
  await open(page, draftPath, "Advanced rules");
  await clickText(page, "summary", "Advanced rules");
  await clickText(page, "button", "Simple");
  if (
    await page.$eval("body", (body) =>
      [...body.querySelectorAll("button")].some(
        (button) => button.textContent.trim() === "Save advanced rules",
      ),
    )
  )
    await clickText(page, "button", "Save advanced rules");
  // Simple rules wait an hour before a payment can run (plan 03-contract §2.3), longer than this
  // check may take. The local chain offers a two-minute demo wait (05-app SC-02 step 4).
  const suggested = await field(page, "Suggested rules", "select");
  await suggested.select("demo");
  await clickText(page, "button", "Save advanced rules");
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll("button")].some(
        (button) => button.textContent.trim() === "Save advanced rules",
      ),
  );
  assert.equal(await suggested.evaluate((select) => select.value), "demo");
  await clickText(page, "button", "Activate fund");
  // Reloading draft setup locked the wallet; this is a real password unlock.
  await confirm(page, "Sign and activate", true);
  await page.waitForFunction(() => location.pathname.startsWith("/fund/"), { timeout: 60000 });
  // New funds are SharedFund contracts (plan 05-app SC-03). The two confirmed approvers are its
  // on-chain members; the organization member is not.
  await waitText(page, "Fund balance");
  const fundPath = new URL(page.url()).pathname;
  // Until the saved profile loads the page shows the "community" theme and treats every fund as a
  // Club (SharedFund.tsx:191-192). The Friends theme proves the profile is in, so the Club line
  // below comes from the saved Club rules.
  await page.waitForSelector('.fund-page[data-theme="friends"]');
  await waitText(page, "Club rules: donations are gifts; the board approves spending.");
  assert.equal(
    await page.$$eval(".fund-metric", (metrics) =>
      metrics
        .find((metric) => metric.querySelector("dt")?.textContent === "Approvals required")
        ?.querySelector("dd")
        ?.textContent.trim(),
    ),
    "2 of 2",
  );
  assert.deepEqual(
    await page.$$eval(".fund-navigation button", (buttons) =>
      buttons.map((button) => button.textContent.trim()),
    ),
    ["Overview", "Requests", "Activity"],
  );
  // SC-03 lists who is in the fund, with names from the API.
  await page.waitForFunction(
    (name) =>
      [...document.querySelectorAll(".member-row strong")].some(
        (row) => row.textContent.trim() === `@${name}` || row.textContent.trim() === name,
      ),
    {},
    approver.username,
  );
  await clickText(page, "button", "Add token");
  await clickText(page, "button", "Add tokens");
  await waitText(page, "Test tokens added to your wallet.");
  // The note can show before the page reads the new wallet balance, and Contribute checks the
  // balance the page holds. Contribute once the page shows the tokens, as a person would see them.
  await page.waitForFunction(() => {
    const label = [...document.querySelectorAll(".review-grid span")].find(
      (span) => span.textContent.trim() === "Available balance",
    );
    return label && label.nextElementSibling?.textContent.trim() !== "$0";
  });
  // A Club's board members still see Contribute (plan 05-app SC-03, R-20).
  await fill(page, "Contribution ($)", "80");
  await clickText(page, "button", "Contribute");
  await confirm(page, "Sign and contribute");
  await waitText(page, "Contributed $80");
  // M1 (05-app §5.6): a member sets a goal; progress is read from the fund (80 of 160).
  await clickText(page, "button", "Set goal");
  await fill(page, "Goal amount ($)", "160");
  await page.$eval(
    ".goal-form input[type=date]",
    (input, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
    new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  );
  await clickText(page, "button", "Save goal");
  await page.waitForFunction(() =>
    document
      .querySelector("[role=progressbar]")
      ?.getAttribute("aria-valuetext")
      ?.startsWith("$80 / $160 · 50% · "),
  );
  await layoutShots(page, "fund");

  // R-79: someone who is not a member on-chain sees the goal but cannot change it.
  await open(member.page, fundPath, "Contribution goal");
  await member.page.waitForSelector("[role=progressbar]");
  assert.equal(
    await member.page.$$eval("button", (buttons) =>
      buttons.some((button) => /^(Set|Change|Remove) goal$/.test(button.textContent.trim())),
    ),
    false,
  );
  await open(member.page, fundPath + "?tab=requests", "Funding requests");
  await clickText(member.page, "button", "New request");
  await fill(member.page, "Title", "Workshop materials");
  await fill(
    member.page,
    "What will this fund support?",
    "Books and printed materials for the next community workshop.",
  );
  await fill(member.page, "Amount ($)", "25");
  const recipient = await field(member.page, "Recipient", "select");
  await member.page.waitForFunction(
    (name) =>
      [...document.querySelectorAll("option")].some((option) => option.textContent === `@${name}`),
    {},
    member.username,
  );
  const recipientAddress = await recipient.evaluate(
    (select, name) => [...select.options].find((option) => option.textContent === `@${name}`).value,
    member.username,
  );
  await recipient.select(recipientAddress);
  await clickText(member.page, "button", "Submit request");
  await waitText(member.page, "Plan and budget");
  const requestPath = new URL(member.page.url()).pathname;
  // The creator also reviews a revision before sponsoring the immutable request.
  await open(page, requestPath, "Plan and budget");
  await fill(page, "Review note", "Please include a materials breakdown.");
  await clickText(page, "button", "Request changes");
  await waitText(page, "Changes requested");
  await member.page.reload();
  await fill(member.page, "Revised plan", "Books: $15. Printed materials: $10. Total: $25.");
  await clickText(member.page, "button", "Save revision and resubmit");
  await waitText(member.page, "VERSION 2");
  await page.reload();
  await clickText(page, "button", "Mark ready for approval");
  await clickText(page, "button", "Submit for on-chain approval");
  await confirm(page, "Sign and submit", true);
  await page.waitForFunction(() => location.pathname.includes("/proposal/"), { timeout: 60000 });
  const proposalPath = new URL(page.url()).pathname;
  // The workspace card shows the open proposal inside the card, not cut off at its edge.
  await open(page, "/", fundName);
  await page.waitForSelector(".fund-card .pill.amber", { timeout: 30000 });
  for (const width of [1366, 390]) {
    await page.setViewport({ width, height: 900 });
    await assertLayout(page);
  }
  await page.setViewport({ width: 1366, height: 900 });
  // Only on-chain members vote (plan 05-app SC-08): the organization member sees the proposal and
  // its votes, but no vote buttons.
  await open(member.page, proposalPath, "Votes");
  await waitText(member.page, "Not voted");
  assert.equal(
    await member.page.$$eval("button", (buttons) =>
      buttons.some((button) => button.textContent.trim() === "Approve" && !button.disabled),
    ),
    false,
  );
  // SC-11: the community page lists the fund and says the owner's vote is needed (05-app §5.7).
  await open(page, orgPath, orgName);
  await page.waitForSelector(`.organization-funds a.fund-card[href="${fundPath}"]`);
  await page.waitForFunction(
    () => document.querySelector(".attention-bar")?.textContent.includes("Your vote is needed"),
    { timeout: 30000 },
  );
  await clickText(page, ".attention-bar a", "Open →");
  await waitText(page, "Votes");
  assert.equal(new URL(page.url()).pathname, proposalPath);
  // A confirmation opened during the route fade must still cover the sidebar.
  await page.evaluate(() => {
    document.querySelector("main.page").animate([{ opacity: 0.36 }, { opacity: 1 }], 60000);
  });
  await clickText(page, "button", "Approve");
  // The page was reloaded above, so the wallet asks for the password again.
  await confirm(page, "Sign and approve", true);
  await page.evaluate(() => document.getAnimations().forEach((animation) => animation.cancel()));
  await waitText(page, "Your approval was recorded.");
  await open(approver.page, proposalPath, "Votes");
  await clickText(approver.page, "button", "Approve");
  await confirm(approver.page, "Sign and approve", true);
  await waitText(approver.page, "Your approval was recorded.");
  // Background tabs pause refresh; restore the payer tab. With both approvals the payment waits
  // the fund's two-minute demo period, and the page switches by the wall clock (SC-08, R-81).
  await page.bringToFront();
  await waitText(page, "Not executable until the waiting period ends.");
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("button")].some(
        (button) => button.textContent.trim() === "Execute" && !button.disabled,
      ),
    { timeout: 180_000 },
  );
  await clickText(page, "button", "Execute");
  await confirm(page, "Sign and execute");
  await waitText(page, `Proposal #${proposalPath.split("/").at(-1)} was executed.`);
  // Executed proposals must not offer a second payment.
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll("button")].some(
        (button) => button.textContent.trim() === "Execute",
      ),
    { timeout: 60000 },
  );
  assert.equal(
    await page.$$eval("button", (buttons) =>
      buttons.some((button) => button.textContent.trim() === "Execute" && !button.disabled),
    ),
    false,
  );
  await open(member.page, requestPath, "Outcome report");
  await fill(
    member.page,
    "Outcome report",
    "The workshop was completed and the learning materials were shared.",
  );
  await clickText(member.page, "button", "Save outcome");
  await waitText(member.page, "Reported outcome");
  await layoutShots(member.page, "request");
  await layoutShots(page, "executed-proposal");
  await open(page, "/", fundName);
  await page.waitForSelector(".fund-card-stats");
  await layoutShots(page, "workspace");
  await open(page, orgPath, orgName);
  await page.waitForSelector(
    `.organization-funds a.fund-card[href="${fundPath}"] .fund-card-stats`,
  );
  await layoutShots(page, "organization");
  await clickText(page, "a", "View funds");
  await page.waitForSelector(".workspace-fund-scope");
  await waitText(page, fundName);
  assert.deepEqual(
    await page.$$eval(".fund-collection a.fund-card", (links) =>
      links.map((link) => link.getAttribute("href")),
    ),
    [fundPath],
  );
  await open(page, fundPath + "?tab=requests", "Workshop materials");
  for (const filter of ["On-chain", "All requests"]) {
    await page.waitForSelector(".fund-page a.proposal-row");
    assert.deepEqual(
      await page.$$eval(".fund-page a.proposal-row", (rows) =>
        rows.map((row) => row.getAttribute("href")),
      ),
      [requestPath],
    );
    await clickText(page, "button", filter);
  }
  await open(page, fundPath, "$55");
  assert.equal(await page.$(".fund-subnavigation"), null);
  await clickText(page, ".fund-navigation button", "Activity");
  await page.waitForSelector('button[aria-label="Refresh activity"] > svg');
  // Reports belong to the old fund page, so a SharedFund's Activity tab must not link to them. The
  // link would sit next to Refresh activity, which is already on screen.
  assert.equal(
    await page.$$eval("main a, main button", (items) =>
      items.some((item) => item.textContent.trim() === "View reports"),
    ),
    false,
  );
  assert.equal(
    await page.$eval('.fund-navigation button[aria-current="page"]', (button) =>
      button.textContent.trim(),
    ),
    "Activity",
  );
  // A SharedFund links to its verification, and /audit runs the SharedFund checks (B6, SC-13).
  await clickText(page, ".fund-navigation button", "Overview");
  await clickText(page, "main a", "Run verification");
  await expectAuditPassed(page);
  await page.waitForSelector('.workspace-sidebar a[href="/audit"][aria-current="page"]');
  await layoutShots(page, "audit");
  // Passed checks fold behind a button that shows every one of them.
  const total = Number(
    (await page.evaluate(() => document.body.innerText)).match(/All (\d+) checks passed/)[1],
  );
  assert.equal(await page.$$eval(".audit-check", (rows) => rows.length), 4);
  await clickText(page, "main button", `Show all ${total} checks`);
  assert.equal(await page.$$eval(".audit-check", (rows) => rows.length), total);
  await clickText(page, ".workspace-sidebar nav a", "Workspace");
  await waitText(page, owner.username);
  assert.equal(await page.$("#password"), null);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: three password accounts, organization invite, saved draft with Club rules and the demo wait, approver invite, activation/unlock, top-up, contribution, request revision, two approvals, waiting period and execution, outcome, verification notice and responsive wallet/fund layouts.",
  );
  console.log(`Screenshots: ${shots}`);
} catch (error) {
  for (const [index, account] of accounts.entries()) {
    await account.page
      .screenshot({ path: resolve(shots, `failure-${index}.png`), fullPage: true })
      .catch(() => {});
  }
  throw error;
} finally {
  await browser.close();
}
