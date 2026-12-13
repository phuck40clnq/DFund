import assert from "node:assert/strict";
import { test } from "node:test";
import {
  usernameIssue,
  passwordIssue,
  confirmationIssue,
  isUsernameTaken,
} from "../src/credentialValidation.ts";

test("username feedback identifies the failed rule and follows server trimming", () => {
  assert.match(usernameIssue(""), /Enter/);
  assert.match(usernameIssue("ab"), /at least 3/);
  assert.match(usernameIssue("a".repeat(31)), /no more than 30/);
  for (const value of ["Nguyễn", "two words", "user-name", "user@name"])
    assert.match(usernameIssue(value), /English letters, numbers or underscores/);
  assert.equal(usernameIssue("  Alice_123  "), "");
});

test("password feedback explains each failure without imposing extra complexity rules", () => {
  assert.match(passwordIssue("", true), /Enter/);
  assert.match(passwordIssue("abcdefg", true), /at least 8/);
  assert.match(passwordIssue("a".repeat(129), true), /no more than 128/);
  assert.match(passwordIssue("Mật khẩu 123", true), /Accented letters/);
  assert.match(passwordIssue("Password\n123", true), /English/);
  for (const value of ["abcdefgh", "12345678", "Symbols!123", " a b c d ", "a".repeat(128)])
    assert.equal(passwordIssue(value, true), "");
});

test("legacy Unicode passwords can still be submitted for sign-in", () => {
  assert.equal(passwordIssue("Mật khẩu cũ 123", false), "");
  assert.match(passwordIssue("short", false), /at least 8/);
});

test("password confirmation compares exact text including spaces and case", () => {
  assert.match(confirmationIssue("Password1", ""), /Confirm/);
  assert.equal(confirmationIssue("Password1", "Password1"), "");
  for (const confirmation of ["password1", "Password1 ", " Password1"])
    assert.equal(confirmationIssue("Password1", confirmation), "Passwords do not match.");
});

test("a 409 means the username is taken only when the server says so, not when the wallet is known", () => {
  const failure = (status, message) => Object.assign(new Error(message), { status });
  assert.equal(isUsernameTaken(failure(409, "This username is already taken.")), true);
  for (const cause of [
    failure(409, "This wallet already has a DFund account."),
    failure(400, "Username must be 3–30 letters, numbers or underscores."),
    new Error("This username is already taken."),
    undefined,
    "This username is already taken.",
  ])
    assert.equal(isUsernameTaken(cause), false, String(cause?.message ?? cause));
});
