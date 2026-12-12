import assert from "node:assert/strict";
import { test } from "node:test";

// Each case loads a fresh copy of the module: one copy is one page's lifetime.
let copies = 0;
const page = () => import(`../src/pageIsolation.ts?page=${++copies}`);

test("Google's script is refused in a page where the wallet key was used", async () => {
  const { noteGoogleLoad, noteKeyUse } = await page();
  noteKeyUse();
  assert.throws(() => noteGoogleLoad(), /Reload the page to continue with Google/);
  noteKeyUse();
});

test("the wallet password and key are refused in a page that loaded Google's script", async () => {
  const { noteGoogleLoad, noteKeyUse } = await page();
  noteGoogleLoad();
  assert.throws(() => noteKeyUse(), /Reload the page before you use your wallet password/);
  noteGoogleLoad();
});

test("a fresh page allows either one", async () => {
  (await page()).noteGoogleLoad();
  (await page()).noteKeyUse();
});
