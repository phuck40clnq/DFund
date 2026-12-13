import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";

export const BASE = process.env.UI_BASE ?? "http://127.0.0.1:5173";
export async function launchBrowser() {
  const executablePath = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find((path) => path && existsSync(path));
  if (!executablePath) throw new Error("Set CHROME_PATH to your Chrome or Edge executable.");
  return puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}
export const waitText = (page, text) =>
  page.waitForFunction(
    (value) => document.body.innerText.includes(value),
    { timeout: 60000 },
    text,
  );
/** Waits for the audit result on /audit and fails with the page text unless every check passed (B6). */
export async function expectAuditPassed(page) {
  await page.waitForFunction(
    () =>
      /checks passed across|checks failed|Could not read|Verification failed/.test(
        document.body.innerText,
      ),
    { timeout: 60000 },
  );
  const text = await page.evaluate(() => document.body.innerText);
  if (!/All \d+ checks passed across/.test(text))
    throw new Error(`Audit did not pass:\n${text.slice(0, 3000)}`);
}
export async function clickText(page, selector, text) {
  const handle = await page.waitForFunction(
    (sel, value) =>
      [...document.querySelectorAll(sel)].find(
        (el) => el.textContent.trim() === value && !el.disabled && el.getClientRects().length,
      ),
    { timeout: 60000 },
    selector,
    text,
  );
  await handle.asElement().click();
}
export async function field(page, label, selector = "input,textarea") {
  const handle = await page.waitForFunction(
    (name, sel) =>
      [...document.querySelectorAll("label")]
        .filter((el) => el.firstChild?.textContent.trim() === name)
        .map((el) => el.querySelector(sel))
        .find((el) => el && el.getClientRects().length && !el.disabled),
    { timeout: 30000 },
    label,
    selector,
  );
  return handle.asElement();
}
// Puppeteer 22+ takes the number of clicks from `count`; `{ clickCount: 3 }` is one click,
// so it never selected the old value. A real triple click is not safe either: blur validation
// can show an error above the field and move it between clicks. Select the value, then delete
// it with a real key press so the app sees a normal edit.
export async function clearInput(element) {
  const focused = await element.evaluate((input) => {
    input.focus();
    input.select();
    return document.activeElement === input;
  });
  // A disabled or hidden field cannot take focus, and Backspace would then edit another field.
  assert.equal(focused, true, "the field to clear has focus");
  await element.press("Backspace");
  assert.equal(await element.evaluate((input) => input.value), "");
}
export async function fill(page, label, value) {
  const element = await field(page, label);
  await clearInput(element);
  await element.type(value);
}
export async function assertLayout(page) {
  const problems = await page.evaluate(() => {
    const failures = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) failures.push("horizontal overflow");
    const visible = (el) => el && el.getClientRects().length;
    const overlap = (a, b) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const groups = [...document.querySelectorAll(".fund-card")].map((card) => [
      ...card.querySelectorAll(
        ":scope > .fund-card-top,:scope > .fund-card-copy,:scope > .fund-card-stats,:scope > .fund-card-footer,:scope > .card-link,:scope > .workspace-card-body,:scope > .fund-art",
      ),
    ]);
    groups.push([
      ...document.querySelectorAll(".topbar > .brand,.topbar > nav,.topbar > .account"),
    ]);
    groups.push([...document.querySelectorAll(".workspace-sidebar > *")]);
    for (const group of groups) {
      const shown = group.filter(visible);
      for (let i = 0; i < shown.length; i++)
        for (let j = i + 1; j < shown.length; j++) {
          if (overlap(shown[i].getBoundingClientRect(), shown[j].getBoundingClientRect()))
            failures.push(
              `overlapping ${shown[i].className || shown[i].tagName} / ${shown[j].className || shown[j].tagName}`,
            );
        }
    }
    // A card clips its content, so a pill or balance pushed past its edge is cut off, not overlapping.
    for (const card of document.querySelectorAll(".fund-card")) {
      const box = card.getBoundingClientRect();
      for (const el of card.querySelectorAll(".pill,.fund-balance,h2,h3")) {
        const rect = el.getBoundingClientRect();
        if (
          visible(el) &&
          (rect.left < box.left - 1 ||
            rect.right > box.right + 1 ||
            rect.top < box.top - 1 ||
            rect.bottom > box.bottom + 1)
        )
          failures.push(`outside its card: ${el.textContent.trim()}`);
      }
    }
    for (const el of document.querySelectorAll("label,small,summary,button,.pill")) {
      if (visible(el) && parseFloat(getComputedStyle(el).fontSize) < 14)
        failures.push(`small text: ${el.textContent.trim()}`);
    }
    for (const panel of document.querySelectorAll(".account-menu[open] > .account-menu-panel")) {
      const rect = panel.getBoundingClientRect();
      if (rect.left < -1 || rect.right > innerWidth + 1)
        failures.push("wallet panel outside viewport");
    }
    const backdrop = document.querySelector(".modal-backdrop");
    if (visible(backdrop)) {
      const sign = backdrop.querySelector(".modal-actions button:last-child");
      const signRect = sign?.getBoundingClientRect();
      if (signRect && (signRect.bottom > innerHeight + 1 || signRect.top < -1))
        failures.push(`confirmation button "${sign.textContent.trim()}" outside viewport`);
      const top = document.elementFromPoint(5, 5);
      if (!backdrop.contains(top))
        failures.push(
          `confirmation covered by ${top ? `${top.tagName}.${top.className} "${top.textContent.trim().slice(0, 60)}"` : "nothing"}`,
        );
    }
    return failures;
  });
  assert.deepEqual(problems, [], `${page.url()} at ${(await page.viewport()).width}px`);
}
