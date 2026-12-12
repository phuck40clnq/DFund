// Google sign-in wiring (A7, ADR-013) without Google: the page gets a stand-in for Google's script, and
// the Google-only API answers are stubbed here. The real account, challenge and salt calls hit the server.
import assert from "node:assert/strict";
import { BASE, launchBrowser, waitText, clickText } from "./helpers.mjs";

const API = process.env.API_BASE ?? "http://127.0.0.1:3001";
const browser = await launchBrowser();
const errors = [];
const password = "Google wallet pass 123!";
const fakeToken = "header.payload.signature";
const seen = { register: null, link: null, google: 0 };
const gis = `window.google = { accounts: { id: {
  initialize(options) { window.__gis = options; },
  renderButton(element) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Continue with Google";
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
    if (url.pathname === "/auth/google") {
      seen.google++;
      return void reply(request, 404, { error: "This Google account has no DFund account." });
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

  // First Google sign-in with no linked account: a dialog asks for a username and a wallet password.
  await page.goto(BASE);
  await clickText(page, "button", "Continue with Google");
  await waitText(page, "Create your DFund account");
  assert.equal(seen.google, 1);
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

  // Account page: link Google with the password; only authKey and the token are sent.
  await page.click(".account-menu > summary");
  await page.click('.account-menu-panel a[href="/account"]');
  await waitText(page, "Google sign-in");
  await clickText(page, "section button", "Continue with Google");
  await page.type("#link-google-password", password);
  await clickText(page, "section button", "Link Google");
  await waitText(page, "Linked to person@example.com.");
  assert.equal(seen.link.idToken, fakeToken);
  assert.match(seen.link.authKey, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(seen.link).includes(password));
  assert.deepEqual(errors, []);
  console.log(
    "PASS: Google button from /auth/config, first sign-in opens the sign-up dialog, validates the wallet password, sends the ID token with an A2 registration (no password), and links Google from the Account page with authKey only.",
  );
} finally {
  await browser.close();
}
