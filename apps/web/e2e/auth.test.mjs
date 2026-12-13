import assert from "node:assert/strict";
import { BASE, launchBrowser, assertLayout, clearInput } from "./helpers.mjs";
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE);
  const button = async (text) => {
    if (text === "Sign out" && !(await page.$eval(".account-menu", (menu) => menu.open)))
      await page.click(".account-menu > summary");
    const el = await page.waitForFunction(
      (t) =>
        [...document.querySelectorAll("button")].find(
          (e) => e.textContent.trim() === t && !e.disabled,
        ),
      {},
      text,
    );
    await el.asElement().click();
  };
  const wait = async (text) =>
    page.waitForFunction((t) => document.body.innerText.includes(t), {}, text);
  async function readableLayout() {
    for (const width of [1280, 390, 320]) {
      await page.setViewport({ width, height: 900 });
      await assertLayout(page);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      const small = await page.evaluate(() =>
        [...document.querySelectorAll("label,small,summary,button,.pill")]
          .filter(
            (element) =>
              element.getClientRects().length &&
              parseFloat(getComputedStyle(element).fontSize) < 14,
          )
          .map((element) => element.textContent),
      );
      assert.deepEqual(small, []);
    }
  }
  await wait("Sign in");
  await readableLayout();
  await button("Create an account");
  const username = "ui_" + Date.now();
  const password = "My passphrase 123!";
  await page.type("#username", username);
  await page.type("#password", "short");
  await page.focus("#username");
  await wait("Password must contain at least 8 characters.");
  assert.equal(
    await page.$eval("#password", (element) => element.getAttribute("aria-invalid")),
    "true",
  );
  assert.equal(
    await page.$eval("#password-error", (element) => element.getAttribute("role")),
    "alert",
  );
  await clearInput(await page.$("#password"));
  await page.type("#password", password);
  assert.equal(await page.$("#password-error"), null);
  await page.type("#confirmation", "different password");
  await button("Create account");
  await wait("Passwords do not match.");
  assert.equal(
    await page.$eval("#confirmation", (element) => element.getAttribute("aria-invalid")),
    "true",
  );
  await clearInput(await page.$("#confirmation"));
  await page.type("#confirmation", password);
  await button("Create account");
  await wait("Workspace");
  await wait(username);
  assert.deepEqual(
    await page.$$eval(".workspace-sidebar nav a", (links) =>
      links.map((link) => link.textContent.trim()),
    ),
    ["Workspace", "Organizations", "Friends", "My tasks", "Verify", "Notifications"],
  );
  assert.equal(await page.$eval(".account-menu", (menu) => menu.open), false);
  await page.click(".account-menu > summary");
  assert.equal(await page.$eval(".account-menu", (menu) => menu.open), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.$eval(".account-menu", (menu) => menu.open), false);
  await page.click('a[href="/tasks"]');
  await page.waitForFunction(() => document.querySelector("main h1")?.textContent === "My tasks");
  assert.equal(await page.$(".fund-workspace"), null);
  assert.equal(await page.$(".fund-card"), null);
  await page.goto(new URL("/?view=tasks", BASE).href);
  await page.waitForFunction(() => location.pathname === "/tasks");
  await page.click('.workspace-sidebar nav a[href="/"]');
  await page.waitForFunction(() => document.querySelector("main h1")?.textContent === "Workspace");
  await page.click('a[href="/create"]');
  await page.waitForFunction(
    () => document.querySelector("main h1")?.textContent === "Create a fund",
  );
  assert.equal(await page.$('main a[href="/organizations"]'), null);
  await page.click('.workspace-sidebar nav a[href="/organizations"]');
  await page.waitForFunction(
    () => document.querySelector("main h1")?.textContent === "Organizations",
  );
  assert.equal(await page.$(".fund-workspace"), null);
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector("main h1")?.textContent === "Organizations",
  );
  await page.click('.workspace-sidebar nav a[href="/"]');
  await page.waitForFunction(() => document.querySelector("main h1")?.textContent === "Workspace");
  // A creator can save a fund and leave setup before another approver joins.
  const draftName = `Study ${Date.now()}`;
  await page.click('a[href="/create"]');
  await wait("Create a fund");
  // The rules answer starts at the template the chosen fund type suggests (plan 05-app SC-02 step 2;
  // §4.2: the Friends type suggests Friends rules). Only Club funds have the funding requests whose
  // member recipients are checked after activation, so the creator switches to Club rules.
  const clubRules = await page.waitForFunction(() =>
    [...document.querySelectorAll('input[name="template"]')].find((input) =>
      input.closest("label")?.textContent.includes("(Club rules)"),
    ),
  );
  assert.equal(
    await page.$eval('.theme-choice[aria-pressed="true"]', (choice) => choice.dataset.theme),
    "friends",
  );
  const checkedRules = () =>
    page.$eval('input[name="template"]:checked', (input) => input.closest("label").textContent);
  assert.match(await checkedRules(), /\(Friends rules\)/);
  await clubRules.asElement().click();
  assert.equal(await clubRules.evaluate((input) => input.checked), true);
  assert.match(await checkedRules(), /\(Club rules\)/);
  await page.type('input[placeholder="For example: Community learning fund"]', draftName);
  await page.type("textarea", "Shared study resources");
  await button("Create");
  await wait("Draft saved.");
  await wait(draftName);
  const draftLink = await page.waitForFunction(
    (name) =>
      [...document.querySelectorAll('a[href^="/draft/"]')].find((link) =>
        link.textContent.includes(name),
      ),
    {},
    draftName,
  );
  await draftLink.asElement().click();
  await wait("Activate fund");
  const draftUrl = page.url();
  await readableLayout();
  assert.equal(
    await page.$$eval(
      "button",
      (buttons) =>
        buttons.find((button) => button.textContent.trim() === "Activate fund")?.disabled,
    ),
    true,
  );
  await page.click('a.back-link[href="/"]');
  await wait(draftName);
  // Fund discovery is only a shortcut. Selecting a name must route to that contract.
  const fixtureAddress = "0x0000000000000000000000000000000000000010";
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.pathname === "/funds" &&
      request.method() === "GET" &&
      new URL(page.url()).pathname.startsWith("/audit")
    ) {
      void request.respond({
        status: 200,
        contentType: "application/json",
        headers: {
          "Access-Control-Allow-Origin": new URL(page.url()).origin,
          "Access-Control-Allow-Credentials": "true",
        },
        body: JSON.stringify({
          funds: [{ id: "fixture", name: "Workshop fund", fund_address: fixtureAddress }],
        }),
      });
    } else void request.continue();
  });
  // Browser Back and workspace navigation both preserve the signing account.
  await page.click('a[href="/audit"]');
  await page.waitForSelector('.workspace-sidebar a[href="/audit"][aria-current="page"]');
  await page.waitForSelector("select");
  assert.equal(await page.$("input[placeholder='0x...']"), null);
  await page.select("select", "manual");
  await page.type("input[placeholder='0x...']", "invalid");
  await button("Verify");
  await wait("Enter a valid fund address.");
  await page.select("select", fixtureAddress);
  await button("Verify");
  await page.waitForFunction(
    (address) => location.pathname === `/audit/${address}`,
    {},
    fixtureAddress,
  );
  await page.waitForSelector("select");
  assert.equal(await page.$eval("select", (element) => element.value), fixtureAddress);
  await page.goBack();
  await wait("Verify");
  await page.goBack();
  await wait(username);
  assert.equal(await page.$("#password"), null);
  await page.click('a[href="/audit"]');
  await page.waitForSelector('.workspace-sidebar a[href="/audit"][aria-current="page"]');
  await page.click('.workspace-sidebar nav a[href="/"]');
  await wait(username);
  assert.equal(await page.$("#password"), null);
  await button("Sign out");
  await wait("Sign in");
  // The spec does not ask the sign-in form to remember the username across the reloads above
  // (today it starts empty), so enter it again whatever the box holds.
  await clearInput(await page.$("#username"));
  await page.type("#username", username);
  await page.type("#password", "incorrect password");
  await button("Sign in");
  await wait("Incorrect username or password.");
  await clearInput(await page.$("#password"));
  await page.type("#password", password);
  await button("Sign in");
  await wait("Workspace");
  await page.reload();
  await wait("Workspace");
  await wait(username);
  assert.equal(await page.$("#password"), null);
  assert.equal(await page.$("#unlock-password"), null);
  // Make the saved draft ready using another account in an isolated browser context.
  await page.goto(draftUrl);
  await button("Invite");
  const inviteLink = await page.waitForSelector("input.invite-link");
  const inviteUrl = await inviteLink.evaluate((element) => element.value);
  const context = await browser.createBrowserContext();
  const approverPage = await context.newPage();
  const approverName = "approver_" + Date.now();
  await approverPage.goto(inviteUrl);
  await approverPage.waitForSelector("#username");
  await approverPage.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "Create an account")
      .click(),
  );
  await approverPage.type("#username", approverName);
  await approverPage.type("#password", password);
  await approverPage.type("#confirmation", password);
  await approverPage.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "Create account")
      .click(),
  );
  const join = await approverPage.waitForFunction(() =>
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent.trim() === "Join fund",
    ),
  );
  await join.asElement().click();
  await approverPage.waitForFunction(() => document.body.innerText.includes("Joined."));
  await context.close();
  await page.reload();
  await button("Activate fund");
  await button("Sign and activate");
  await page.waitForSelector("#unlock-password");
  await readableLayout();
  await button("Cancel");
  await wait("Wallet unlock cancelled.");
  // Cancelling the password prompt releases the setup lock, so activation can retry.
  await button("Activate fund");
  await button("Sign and activate");
  await page.waitForSelector("#unlock-password");
  await page.type("#unlock-password", "incorrect password");
  await button("Unlock");
  await wait("Incorrect password. Try again.");
  await clearInput(await page.$("#unlock-password"));
  await page.type("#unlock-password", password);
  await button("Unlock");
  await page.waitForFunction(() => location.pathname.startsWith("/fund/"), { timeout: 60000 });
  assert.equal(await page.$("#unlock-password"), null);
  // Until the fund's saved profile loads, the page shows the "community" theme and treats the fund
  // as Club (SharedFund.tsx:191-192). The Friends theme proves the profile is in, so the Requests
  // tab below comes from the saved Club rules.
  await page.waitForSelector('.fund-page[data-theme="friends"]');
  await button("Requests");
  await button("New request");
  await page.waitForFunction(
    (name) =>
      [...document.querySelectorAll("option")].some(
        (option) => option.textContent.trim() === `@${name}`,
      ),
    {},
    approverName,
  );
  const recipient = await page.$eval(
    "select",
    (select, name) =>
      [...select.options].find((option) => option.textContent.trim() === `@${name}`).value,
    approverName,
  );
  await page.select("select", recipient);
  assert.equal(await page.$("input[placeholder='0x...']"), null);
  await page.select("select", "manual");
  await page.waitForSelector("input[placeholder='0x...']");
  await button("Sign out");
  await wait("Sign in");
  await page.goto(new URL("/audit", BASE).href);
  await wait("Verify");
  await page.waitForSelector("input[placeholder='0x...']");
  assert.equal(await page.$("select"), null);
  assert.equal(await page.$(".workspace-sidebar"), null);
  await wait("Back to workspace");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: saved draft and deferred activation, registration, confirmation mismatch, logout, invalid password, login, fund selection, manual validation, verification return navigation, cookie session restoration, password unlock cancellation/retry, activation, member recipients, desktop and mobile layout.",
  );
} finally {
  await browser.close();
}
