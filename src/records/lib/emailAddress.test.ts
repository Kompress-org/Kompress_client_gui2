import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";
import { isEmailAddress } from "./emailAddress.ts";

const { diagnosticsFor } = loadSource("records/lib/semantics") as typeof import("./semantics.ts");

// The same characters as in the tests of the server and the terminal client.
const HIDDEN = [
  " ", "\t", "\n", "\0", "\u{7F}", "\u{85}", "\u{A0}", "\u{AD}", "\u{34F}", "\u{61C}",
  "\u{200B}", "\u{200C}", "\u{200D}", "\u{200E}", "\u{200F}", "\u{2028}", "\u{202A}",
  "\u{202E}", "\u{2060}", "\u{2066}", "\u{2069}", "\u{2800}", "\u{3000}", "\u{3164}",
  "\u{FE0F}", "\u{FEFF}", "\u{E0041}",
];

test("an address with a blank or invisible character anywhere is rejected", () => {
  for (const character of HIDDEN) {
    for (const address of [
      `${character}admin@firma.sk`,
      `ad${character}min@firma.sk`,
      `admin@fir${character}ma.sk`,
      `admin@firma.sk${character}`,
    ]) {
      assert.equal(isEmailAddress(address), false, JSON.stringify(address));
    }
  }
});

test("visible international characters are accepted", () => {
  for (const address of [
    "user.name+tag@example.com",
    "čšěř@example.com",
    "c\u{30C}islo@firma.sk",
    "info@účtovníctvo.sk",
    "用户@例子.公司",
    "😀@firma.sk",
  ]) {
    assert.equal(isEmailAddress(address), true, address);
  }
});

test("an address without its parts is rejected", () => {
  for (const address of ["", "admin", "admin@", "@firma.sk", "admin@firma", "a@b@firma.sk", "Admin <admin@firma.sk>"]) {
    assert.equal(isEmailAddress(address), false, address);
  }
});

test("an email field reports a hidden character as an error and stays quiet otherwise", () => {
  assert.equal(diagnosticsFor("email", "admin\u{200B}@firma.sk")[0]?.level, "error");
  assert.equal(diagnosticsFor("email", "\u{202E}admin@firma.sk")[0]?.level, "error");
  assert.deepEqual(diagnosticsFor("email", "admin@firma.sk"), []);
  assert.deepEqual(diagnosticsFor("email", ""), []);
});
