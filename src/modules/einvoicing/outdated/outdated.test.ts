import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { confirmedByWord } from "./outdated.ts";

test("only the whole word lets an outdated invoice go out", () => {
  for (const typed of ["stara", " Stara "]) assert.equal(confirmedByWord(typed, "stara"), true);
  for (const typed of ["", "star", "nova"]) assert.equal(confirmedByWord(typed, "stara"), false);
  assert.equal(confirmedByWord("", ""), false);
});

test("the word of every language can be typed without diacritics", () => {
  for (const language of ["en", "sk", "cs", "hu"]) {
    const texts = readFileSync(new URL(`./locales/${language}.ftl`, import.meta.url), "utf8");
    const word = /^outdated-word = (.+)$/m.exec(texts)?.[1] ?? "";
    assert.match(word, /^[a-z]+$/, language);
    assert.equal(confirmedByWord(word, word), true);
  }
});
