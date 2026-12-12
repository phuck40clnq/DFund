// MetaMask flows (04-wallet-auth.md §7.3, §8) with a stand-in extension. Adds data; never resets it.
import assert from "node:assert/strict";
import { BASE, launchBrowser, waitText, clickText, fill } from "./helpers.mjs";
import { installExtension, mockExtension } from "./wallet-extension.mjs";

const browser = await launchBrowser();
const errors = [];
const password = "Extension check 123!";
const suffix = Date.now().toString(36);
const noUnlockPrompt = async (page) => assert.equal(await page.$("#unlock-password"), null);

async function register(page, username) {
  await page.goto(BASE);
  await clickText(page, "button", "Create an account");
  await page.type("#username", username);
  await page.type("#password", password);
  await page.type("#confirmation", password);
  await clickText(page, "button", "Create account");
  await waitText(page, "Workspace");
}
async function signOut(page) {
  await page.click(".account-menu > summary");
  await clickText(page, ".account-menu-panel button", "Sign out");
  await waitText(page, "Sign in with MetaMask");
}

try {
  const extension = mockExtension();
  const page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await installExtension(page, extension);
  await page.setViewport({ width: 1280, height: 900 });

  // An extension account with no DFund account cannot sign in, and nothing is created (R-69).
  await page.goto(BASE);
  await clickText(page, "button", "Sign in with MetaMask");
  await waitText(page, "This MetaMask account has no DFund account yet.");
  assert.equal(await page.$(".workspace-sidebar"), null);

  // A password account exports its key (A4); the key goes into the extension, like a user would do.
  const owner = `mm_${suffix}`;
  await register(page, owner);
  await page.click(".account-menu > summary");
  await clickText(page, ".account-menu-panel button", "Export private key");
  await page.click(".modal input[type=checkbox]");
  await page.type("#export-password", password);
  await clickText(page, ".modal button", "Show key");
  const key = await (await page.waitForSelector("#exported-key")).evaluate((input) => input.value);
  await clickText(page, ".modal button", "Done");
  extension.use(key);
  await signOut(page);

  // Declining in the extension signs nobody in.
  extension.reject = true;
  await clickText(page, "button", "Sign in with MetaMask");
  await waitText(page, "You declined the signature in MetaMask. You are not signed in.");
  extension.reject = false;

  await clickText(page, "button", "Sign in with MetaMask");
  await waitText(page, "Workspace");
  await waitText(page, owner);
  assert.ok(extension.calls.includes("personal_sign"));

  // A fund needs a second member; the approver uses a password account in its own browser context.
  await page.click('a[href="/create"]');
  await waitText(page, "Create a fund");
  await page.type('input[placeholder="For example: Community learning fund"]', `MM ${suffix}`);
  await page.type("textarea", "MetaMask signing check");
  await clickText(page, "button", "Create");
  await waitText(page, "Draft saved.");
  const draftLink = await page.waitForFunction(
    (name) =>
      [...document.querySelectorAll('a[href^="/draft/"]')].find((link) =>
        link.textContent.includes(name),
      ),
    {},
    `MM ${suffix}`,
  );
  await draftLink.asElement().click();
  await clickText(page, "button", "Invite");
  const inviteUrl = await (
    await page.waitForSelector("input.invite-link")
  ).evaluate((input) => input.value);
  const context = await browser.createBrowserContext();
  const approver = await context.newPage();
  await approver.goto(inviteUrl);
  await clickText(approver, "button", "Create an account");
  await approver.type("#username", `mma_${suffix}`);
  await approver.type("#password", password);
  await approver.type("#confirmation", password);
  await clickText(approver, "button", "Create account");
  await clickText(approver, "button", "Join fund");
  await waitText(approver, "Joined.");
  await context.close();

  // The extension signs the activation: the app adds and selects the local network, never asks a password.
  await page.reload();
  await clickText(page, "button", "Activate fund");
  await clickText(page, ".modal button", "Sign and activate");
  await page.waitForFunction(() => location.pathname.startsWith("/fund/"), { timeout: 60000 });
  await noUnlockPrompt(page);
  assert.equal(extension.added?.chainId, "0x7a69");
  assert.equal(extension.chainId, 31337);
  assert.ok(extension.sent.length >= 1);

  // After a reload the session reconnects to the extension silently and signs with it again.
  const requestsBefore = extension.calls.filter((call) => call === "eth_requestAccounts").length;
  await page.reload();
  await waitText(page, "Fund balance");
  assert.equal(
    extension.calls.filter((call) => call === "eth_requestAccounts").length,
    requestsBefore,
    "no extension prompt on page load",
  );
  await clickText(page, "button", "Add token");
  await clickText(page, "button", "Add tokens");
  await waitText(page, "Test tokens added to your wallet.");
  await page.waitForFunction(() => {
    const label = [...document.querySelectorAll(".review-grid span")].find(
      (span) => span.textContent.trim() === "Available balance",
    );
    return label && label.nextElementSibling?.textContent.trim() !== "$0";
  });
  await fill(page, "Contribution ($)", "10");
  await clickText(page, "button", "Contribute");
  await clickText(page, ".modal button", "Sign and contribute");
  await waitText(page, "Contributed $10");
  await noUnlockPrompt(page);
  assert.ok(extension.sent.length >= 2);

  // Signing out forgets the extension; the next sign-in starts from the form again.
  await signOut(page);
  assert.equal(await page.evaluate(() => localStorage.getItem("dfund.signer")), null);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: MetaMask sign-in refuses unknown and declined accounts, signs in an exported key, adds the local network, signs activation and a contribution without a password, reconnects after reload without a prompt, and forgets the extension on sign-out.",
  );
} finally {
  await browser.close();
}
