// Google sign-in wiring (A7, ADR-013) without Google: the page gets a stand-in for Google's script, and
// the Google-only API answers are stubbed here. The real account, challenge and salt calls hit the server.
import assert from "node:assert/strict";
import { BASE, launchBrowser, waitText, clickText } from "./helpers.mjs";

const API = process.env.API_BASE ?? "http://127.0.0.1:3001";
const browser = await launchBrowser();
// ADR-013 #8: Google's script only ever runs in its own page load, never where the password is typed.
const googleScript = (page) =>
  page.evaluate(() =>
    Boolean(document.querySelector('script[src^="https://accounts.google.com/gsi/client"]')),
  );
const navigating = (page, action) =>
  Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), action()]);
const errors = [];
const password = "Google wallet pass 123!";
const fakeToken = "header.payload.signature";
const seen = { register: null, link: null, google: 0, nonces: 0 };
const gis = `window.google = { accounts: { id: {
  initialize(options) { window.__gis = options; },
  renderButton(element) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Pick Google account";
    button.onclick = () => window.__gis.callback({ credential: ${JSON.stringify(fakeToken)} });
    element.append(button);
  },
} } };`;

try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setRequestInterception(true);
  const cors = {
    "Access-Control-Allow-Origin": new URL(BASE).origin,
    "Access-Control-Allow-Credentials": "true",
  };
  const reply = (request, status, body) =>
    request.respond({
      status,
      contentType: "application/json",
      headers: cors,
      body: JSON.stringify(body),
    });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.href.startsWith("https://accounts.google.com/gsi/client"))
      return void request.respond({ status: 200, contentType: "text/javascript", body: gis });
    if (!url.href.startsWith(API) || request.method() === "OPTIONS") return void request.continue();
    if (url.pathname === "/auth/config")
      return void reply(request, 200, { googleClientId: "test.apps.googleusercontent.com" });
    if (url.pathname === "/auth/google/nonce")
      return void reply(request, 200, { nonce: `e2e-nonce-${++seen.nonces}` });
    if (url.pathname === "/auth/google") {
      // The first sign-in finds no account; later ones find the linked account.
      if (++seen.google === 1)
        return void reply(request, 404, { error: "This Google account has no DFund account." });
      return void reply(request, 200, { user: seen.user });
    }
    if (url.pathname === "/auth/google/link") {
      seen.link = JSON.parse(request.postData());
      return void reply(request, 200, { ok: true, email: "person@example.com" });
    }
    if (url.pathname === "/auth/register") {
      // The server under test has no GOOGLE_CLIENT_ID; check the token is sent, then register without it.
      const body = JSON.parse(request.postData());
      seen.register = body;
      const { googleIdToken: _unused, ...rest } = body;
      return void request.continue({ postData: JSON.stringify(rest) });
    }
    request.continue();
  });

  // First Google sign-in with no linked account: Google's step is a page load of its own, with a nonce.
  await page.goto(BASE);
  assert.equal(await googleScript(page), false, "the sign-in page does not load Google's script");
  await navigating(page, () => clickText(page, "button", "Continue with Google"));
  await waitText(page, "Google only confirms who you are.");
  assert.equal(new URL(page.url()).search, "?google=signin");
  assert.ok(await googleScript(page));
  await page.waitForFunction(() => window.__gis?.nonce);
  // The latest nonce the server issued (React's dev mode mounts twice, so it may issue two).
  assert.equal(await page.evaluate(() => window.__gis.nonce), `e2e-nonce-${seen.nonces}`);
  await navigating(page, () => clickText(page, "dialog button", "Pick Google account"));
  // After a reload, a dialog asks for a username and a wallet password.
  await waitText(page, "Create your DFund account");
  assert.equal(seen.google, 1);
  assert.equal(await googleScript(page), false, "the password page never loaded Google's script");
  const username = `gg_${Date.now().toString(36)}`;
  await page.type("#google-username", username);
  await page.type("#google-password", "short");
  await page.type("#google-confirmation", "short");
  await clickText(page, "dialog button", "Create account");
  await waitText(page, "Password must contain at least 8 characters.");
  assert.equal(seen.register, null, "nothing is sent while the form is invalid");
  for (const id of ["#google-password", "#google-confirmation"]) {
    await page.$eval(id, (input) => {
      input.select();
    });
    await page.keyboard.press("Backspace");
    await page.type(id, password);
  }
  await clickText(page, "dialog button", "Create account");
  await waitText(page, "Workspace");
  await waitText(page, username);
  assert.equal(seen.register.googleIdToken, fakeToken);
  assert.equal(seen.register.username, username);
  assert.ok(!("password" in seen.register), "the password never leaves the page");
  assert.equal(await page.$("#username"), null, "the password form was not submitted instead");

  assert.equal(new URL(page.url()).search, "", "the Google step left the address bar");

  // Account page: Google's step loads alone; the password is typed after a reload.
  await page.click(".account-menu > summary");
  await page.click('.account-menu-panel a[href="/account"]');
  await waitText(page, "Google sign-in");
  await navigating(page, () => clickText(page, "section button", "Link Google account"));
  await waitText(page, "Google only confirms who you are.");
  await page.waitForFunction(() => window.__gis?.nonce);
  assert.equal(await page.evaluate(() => window.__gis.nonce), `e2e-nonce-${seen.nonces}`);
  await navigating(page, () => clickText(page, "dialog button", "Pick Google account"));
  await waitText(page, "Enter your password to finish linking it.");
  assert.equal(await googleScript(page), false);
  await page.type("#link-google-password", password);
  await clickText(page, "section button", "Link Google");
  await waitText(page, "Linked to person@example.com.");
  assert.equal(seen.link.idToken, fakeToken);
  assert.match(seen.link.authKey, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(seen.link).includes(password));
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, "/account");

  // A Google sign-in that finds the account reloads into a page without Google's script.
  seen.user = {
    address: "0x0000000000000000000000000000000000000001",
    username,
    displayName: username,
    keySeenByServer: false,
    hasPassword: true,
  };
  await page.click(".account-menu > summary");
  await clickText(page, ".account-menu-panel button", "Sign out");
  await navigating(page, () => clickText(page, "button", "Continue with Google"));
  await waitText(page, "Google only confirms who you are.");
  await navigating(page, () => clickText(page, "dialog button", "Pick Google account"));
  assert.equal(seen.google, 2);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(await googleScript(page), false);
  assert.equal(await page.evaluate(() => window.__gis), undefined, "a fresh page");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: Google button from /auth/config; Google's script runs only in its own page load with a server nonce; first sign-in reloads into the sign-up dialog (no Google script), validates the wallet password, sends the ID token with an A2 registration (no password); links Google from the Account page with authKey only, the password typed after a reload; a found account reloads into a page without Google's script.",
  );
} finally {
  await browser.close();
}
