// Additive workflow check against a running demo/shared HTTPS origin. Never resets data.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { BASE, launchBrowser, waitText, clickText, field, fill, assertLayout } from "./helpers.mjs";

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
  await clickText(page, "button", "Activate fund");
  // Reloading draft setup locked the wallet; this is a real password unlock.
  await confirm(page, "Sign and activate", true);
  await page.waitForFunction(() => location.pathname.startsWith("/fund/"), { timeout: 60000 });
  await waitText(page, "Fund balance");
  await waitText(page, "3 members");
  const fundPath = new URL(page.url()).pathname;
  await page.waitForSelector('button[aria-label="Refresh fund"] > svg');
  assert.deepEqual(
    await page.$$eval(".fund-navigation button", (buttons) =>
      buttons.map((button) => button.textContent.trim()),
    ),
    ["Overview", "Requests", "Activity"],
  );
  await clickText(page, ".fund-heading button", "Invite friends");
  await page.waitForSelector(".fund-details[open] .fund-friend-invites");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".fund-details", { hidden: true });
  await clickText(page, "button", "Details");
  await page.waitForSelector(".fund-details[open]");
  assert.equal(
    await page.$eval(".fund-details-address code", (address) => address.textContent.toLowerCase()),
    fundPath.split("/").at(-1).toLowerCase(),
  );
  await clickText(page, ".fund-details button", "View members");
  await waitText(page, "Fund members");
  assert.equal(await page.$(".fund-page .organization-list"), null);
  await clickText(page, ".fund-details summary", "Other members (1)");
  const addFriend = await page.waitForSelector(
    `button[aria-label="Add ${member.username} as a friend"]`,
  );
  await addFriend.click();
  await waitText(page, "Request sent");
  await open(member.page, "/friends", "Received");
  await clickText(member.page, "button", "Accept");
  await waitText(member.page, "Friend request accepted.");
  await page.bringToFront();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".fund-member-actions .pill")].some(
      (pill) => pill.textContent === "Friends",
    ),
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector(".fund-details", { hidden: true });
  await clickText(page, "button", "Add token");
  await clickText(page, "button", "Add tokens");
  await waitText(page, "Test tokens added to your wallet.");
  await fill(page, "Amount ($)", "80");
  await clickText(page, "button", "Contribute");
  await confirm(page, "Approve and contribute");
  await waitText(page, "Contributed $80");
  await layoutShots(page, "fund");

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
  await open(member.page, proposalPath, "Only fund approvers can vote.");
  assert.equal(
    await member.page.$$eval("button", (buttons) =>
      buttons.some((button) => button.textContent.trim() === "Approve" && !button.disabled),
    ),
    false,
  );
  await page.bringToFront();
  await clickText(page, "button", "Approve");
  await confirm(page, "Sign approval");
  await waitText(page, "Your vote was recorded");
  await open(approver.page, proposalPath, "Approver votes");
  await clickText(approver.page, "button", "Approve");
  await confirm(approver.page, "Sign approval", true);
  await approver.page.waitForFunction(
    () =>
      document.body.innerText.includes("Your vote was recorded") ||
      document.body.innerText.includes("Your signed vote was submitted"),
    { timeout: 60000 },
  );
  // Background tabs pause refresh; restore the payer tab before waiting for the second vote.
  await page.bringToFront();
  await clickText(page, "button", "Send payment");
  await confirm(page, "Sign and send payment");
  await waitText(page, "Sent $25");
  // Executed proposals must not offer a second payment.
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll("button")].some(
        (button) => button.textContent.trim() === "Send payment",
      ),
    { timeout: 60000 },
  );
  assert.equal(
    await page.$$eval("button", (buttons) =>
      buttons.some((button) => button.textContent.trim() === "Send payment" && !button.disabled),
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
  assert.equal(await page.$(`main a[href="${fundPath}"]`), null);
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
  await clickText(page, "a", "View reports");
  await page.waitForSelector(".fund-activity-back");
  await clickText(page, "a", "Back to activity");
  assert.equal(
    await page.$eval('.fund-navigation button[aria-current="page"]', (button) =>
      button.textContent.trim(),
    ),
    "Activity",
  );
  await clickText(page, "button", "Details");
  await clickText(page, ".fund-details button", "Compare records");
  await clickText(page, "a", "Run verification");
  await waitText(page, "checks passed");
  await page.waitForSelector('.workspace-sidebar a[href="/audit"][aria-current="page"]');
  await layoutShots(page, "audit");
  await clickText(page, ".workspace-sidebar nav a", "Workspace");
  await waitText(page, owner.username);
  await open(page, fundPath + "?tab=organizations", "Fund members");
  assert.equal(await page.$(".fund-page .organization-list"), null);
  assert.equal(await page.$("#password"), null);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: three password accounts, organization invite, saved draft, approver invite, activation/unlock, top-up, contribution, request revision, two approvals, one payout, outcome, independent audit and responsive wallet/fund layouts.",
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
