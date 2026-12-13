// MetaMask flows (04-wallet-auth.md §7.3, §8) with a stand-in extension. Adds data; never resets it.
import assert from "node:assert/strict";
import { generatePrivateKey } from "viem/accounts";
import { BASE, launchBrowser, waitText, clickText, fill, clearInput } from "./helpers.mjs";
import { emitExtension, installExtension, mockExtension } from "./wallet-extension.mjs";

const browser = await launchBrowser();
const errors = [];
const password = "Extension check 123!";
const suffix = Date.now().toString(36);
const noUnlockPrompt = async (page) => assert.equal(await page.$("#unlock-password"), null);
const switchedNotice = "MetaMask switched to another account, so DFund stopped using it.";
const disconnectedNotice = "MetaMask disconnected or locked, so DFund stopped using it.";
const signerNotice = (page, scope, text) =>
  page.waitForFunction(
    (selector, expected) =>
      document
        .querySelector(`${selector} [data-testid="signer-notice"]`)
        ?.textContent.includes(expected),
    {},
    scope,
    text,
  );
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function register(page, username) {
  await page.goto(BASE);
  await clickText(page, "button", "Create an account");
  await page.type("#username", username);
  await page.type("#password", password);
  await page.type("#confirmation", password);
  await clickText(page, "button", "Create account");
  await waitText(page, "Workspace");
}
async function contribute(page, amount) {
  await fill(page, "Contribution ($)", String(amount));
  await clickText(page, "button", "Contribute");
  await clickText(page, ".modal button", "Sign and contribute");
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
  await contribute(page, 10);
  await waitText(page, "Contributed $10.");
  await noUnlockPrompt(page);
  assert.ok(extension.sent.length >= 2);

  // Signing out forgets the extension; the next sign-in starts from the form again.
  const fundUrl = page.url();
  await signOut(page);
  assert.equal(await page.evaluate(() => localStorage.getItem("dfund.signer")), null);

  // A5: a password session connects MetaMask from the Account page; only the matching account.
  await clearInput(await page.$("#username"));
  await page.type("#username", owner);
  await page.type("#password", password);
  await clickText(page, "form button.primary", "Sign in");
  await waitText(page, "Workspace");
  await page.click(".account-menu > summary");
  await page.click('.account-menu-panel a[href="/account"]');
  await waitText(page, "This browser signs with your password-protected key.");
  extension.use(generatePrivateKey());
  await clickText(page, "button", "Connect MetaMask");
  await waitText(page, "This MetaMask account is not this DFund account's wallet.");
  extension.use(key);
  await clickText(page, "button", "Connect MetaMask");
  await waitText(page, "MetaMask signs for this account.");
  let sent = extension.sent.length;
  await page.goto(fundUrl);
  await waitText(page, "Fund balance");
  await contribute(page, 5);
  await waitText(page, "Contributed $5.");
  await noUnlockPrompt(page);
  assert.ok(extension.sent.length > sent, "MetaMask signed the contribution");

  // MetaMask switches to another account: DFund stops using it and never signs as that account.
  extension.use(generatePrivateKey());
  await emitExtension(page, "accountsChanged", [extension.account.address]);
  await page.waitForFunction(() => localStorage.getItem("dfund.signer") === null);
  sent = extension.sent.length;
  await contribute(page, 4);
  await page.waitForSelector("#unlock-password");
  await signerNotice(page, ".wallet-unlock", switchedNotice);
  await page.type("#unlock-password", password);
  await clickText(page, ".modal button", "Unlock");
  await waitText(page, "Contributed $4.");
  assert.equal(extension.sent.length, sent, "the switched MetaMask account never signed");
  await page.click(".account-menu > summary");
  await page.click('.account-menu-panel a[href="/account"]');
  await waitText(page, "This browser signs with your password-protected key.");
  await signerNotice(page, "#root", switchedNotice);

  // Disconnected or locked (no accounts): the same.
  extension.use(key);
  await clickText(page, "button", "Connect MetaMask");
  await waitText(page, "MetaMask signs for this account.");
  assert.equal(await page.$('[data-testid="signer-notice"]'), null, "connecting clears the notice");
  await emitExtension(page, "accountsChanged", []);
  await signerNotice(page, "#root", disconnectedNotice);
  await waitText(page, "This browser signs with your password-protected key.");
  assert.equal(await page.evaluate(() => localStorage.getItem("dfund.signer")), null);

  // A network change keeps the same account, but catches an account switch it reveals.
  await clickText(page, "button", "Connect MetaMask");
  await waitText(page, "MetaMask signs for this account.");
  extension.chainId = 1;
  await emitExtension(page, "chainChanged", "0x1");
  await pause(500);
  await waitText(page, "MetaMask signs for this account.");
  assert.equal(await page.$('[data-testid="signer-notice"]'), null, "same account: still MetaMask");
  extension.use(generatePrivateKey());
  await emitExtension(page, "chainChanged", "0x1");
  await signerNotice(page, "#root", switchedNotice);
  extension.use(key);
  await clickText(page, "button", "Connect MetaMask");
  await waitText(page, "MetaMask signs for this account.");

  // Back to the password key: MetaMask no longer signs.
  await page.goto(new URL("/account", BASE).href);
  await clickText(page, "button", "Stop using MetaMask");
  await waitText(page, "This browser signs with your password-protected key.");
  sent = extension.sent.length;
  await page.goto(fundUrl);
  await waitText(page, "Fund balance");
  await contribute(page, 6);
  await page.waitForSelector("#unlock-password");
  await page.type("#unlock-password", password);
  await clickText(page, ".modal button", "Unlock");
  await waitText(page, "Contributed $6.");
  assert.equal(extension.sent.length, sent, "the in-tab key signed, not MetaMask");

  // From the password prompt, switch to MetaMask; the retry signs there.
  await page.reload();
  await waitText(page, "Fund balance");
  await contribute(page, 7);
  await page.waitForSelector("#unlock-password");
  await clickText(page, ".modal button", "Use MetaMask instead");
  await waitText(page, "MetaMask is connected. Press the button again to sign with MetaMask.");
  await noUnlockPrompt(page);
  await clickText(page, "button", "Contribute");
  await clickText(page, ".modal button", "Sign and contribute");
  await waitText(page, "Contributed $7.");
  await noUnlockPrompt(page);
  assert.ok(extension.sent.length > sent, "MetaMask signed after the switch");

  // A6: an account that only MetaMask can sign for, in its own browser context.
  const newcomer = mockExtension(key);
  const soloContext = await browser.createBrowserContext();
  const solo = await soloContext.newPage();
  solo.on("pageerror", (error) => errors.push(`solo: ${error.message}`));
  await installExtension(solo, newcomer);
  await solo.goto(BASE);
  await clickText(solo, "button", "Create an account");
  await clickText(solo, "button", "Create account with MetaMask");
  await waitText(solo, "Enter your username.");
  const soloName = `mms_${suffix}`;
  await solo.type("#wallet-username", soloName);
  await solo.type("#wallet-display-name", "M");
  await clickText(solo, "button", "Create account with MetaMask");
  await waitText(solo, "Display name must contain 2-60 characters.");
  await solo.type("#wallet-display-name", "ai Anh");
  await clickText(solo, "button", "Create account with MetaMask");
  await waitText(solo, "This MetaMask account already has a DFund account.");
  newcomer.use(generatePrivateKey());
  // A username another account already has is refused before MetaMask signs anything.
  const signsBefore = newcomer.calls.filter((call) => call === "personal_sign").length;
  await clearInput(await solo.$("#wallet-username"));
  await solo.type("#wallet-username", owner.toUpperCase());
  await clickText(solo, "button", "Create account with MetaMask");
  await waitText(solo, "This username is already taken. Choose another username.");
  assert.equal(newcomer.calls.filter((call) => call === "personal_sign").length, signsBefore);
  await clearInput(await solo.$("#wallet-username"));
  await solo.type("#wallet-username", soloName);
  newcomer.reject = true;
  await clickText(solo, "button", "Create account with MetaMask");
  await waitText(solo, "You declined the signature in MetaMask. No account was created.");
  newcomer.reject = false;
  await clickText(solo, "button", "Create account with MetaMask");
  await waitText(solo, "Workspace");
  await waitText(solo, "Mai Anh");
  await solo.click(".account-menu > summary");
  assert.equal(
    await solo.$$eval(".account-menu-panel button", (buttons) =>
      buttons.some((button) => button.textContent.trim() === "Export private key"),
    ),
    false,
    "no key to export: MetaMask holds it",
  );
  await solo.click('.account-menu-panel a[href="/account"]');
  await waitText(solo, "MetaMask signs for this account.");
  await waitText(solo, soloName);
  assert.equal(await solo.$("#choose-username"), null, "the username is already chosen");
  assert.equal(
    await solo.$$eval("button", (b) =>
      b.some((x) => x.textContent.trim() === "Stop using MetaMask"),
    ),
    false,
  );

  // The MetaMask-only account creates a fund; the password owner joins; MetaMask signs activation.
  await solo.click('.workspace-sidebar nav a[href="/"]');
  await (await solo.waitForSelector('a[href="/create"]')).click();
  await waitText(solo, "Create a fund");
  await solo.type('input[placeholder="For example: Community learning fund"]', `Solo ${suffix}`);
  await solo.type("textarea", "MetaMask-only account check");
  await clickText(solo, "button", "Create");
  await waitText(solo, "Draft saved.");
  const soloDraft = await solo.waitForFunction(
    (name) =>
      [...document.querySelectorAll('a[href^="/draft/"]')].find((link) =>
        link.textContent.includes(name),
      ),
    {},
    `Solo ${suffix}`,
  );
  await soloDraft.asElement().click();
  await clickText(solo, "button", "Invite");
  const soloInvite = await (
    await solo.waitForSelector("input.invite-link")
  ).evaluate((input) => input.value);
  await page.goto(soloInvite);
  await clickText(page, "button", "Join fund");
  await waitText(page, "Joined.");
  await solo.reload();
  await clickText(solo, "button", "Activate fund");
  await clickText(solo, ".modal button", "Sign and activate");
  await solo.waitForFunction(() => location.pathname.startsWith("/fund/"), { timeout: 60000 });
  await noUnlockPrompt(solo);
  assert.ok(newcomer.sent.length >= 1);

  // MetaMask locked on reload: nothing opens on load; signing asks to connect MetaMask, not a password.
  newcomer.locked = true;
  await solo.reload();
  await waitText(solo, "Fund balance");
  await clickText(solo, "button", "Add token");
  await clickText(solo, "button", "Add tokens");
  await waitText(solo, "Test tokens added to your wallet.");
  await solo.waitForFunction(() => {
    const label = [...document.querySelectorAll(".review-grid span")].find(
      (span) => span.textContent.trim() === "Available balance",
    );
    return label && label.nextElementSibling?.textContent.trim() !== "$0";
  });
  await contribute(solo, 8);
  await waitText(solo, "This account signs with MetaMask.");
  assert.equal(await solo.$("#unlock-password"), null, "no password field for this account");
  await clickText(solo, ".modal button", "Connect MetaMask");
  await waitText(solo, "MetaMask is connected. Press the button again to sign with MetaMask.");
  await clickText(solo, "button", "Contribute");
  await clickText(solo, ".modal button", "Sign and contribute");
  await waitText(solo, "Contributed $8.");

  // Next visit: sign in with MetaMask (A3) works for the MetaMask-only account.
  await signOut(solo);
  await clickText(solo, "button", "Sign in with MetaMask");
  await waitText(solo, "Workspace");
  await waitText(solo, "Mai Anh");
  await soloContext.close();
  await signOut(page);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: MetaMask sign-in refuses unknown and declined accounts, signs in an exported key, adds the local network, signs activation and a contribution without a password, reconnects after reload without a prompt, and forgets the extension on sign-out. A5: connects MetaMask to a password session only for the matching account, signs with it, stops using it, and switches to it from the password prompt, and stops using it (with a notice, signing with the password key instead) when MetaMask switches account, disconnects, or reveals a switch on a network change. A6: creates a MetaMask-only account with a username (refuses a missing or taken username, short names, known wallets and declines), no key export, activates and contributes with MetaMask, asks to connect MetaMask instead of a password, and signs in again with MetaMask.",
  );
} finally {
  await browser.close();
}
