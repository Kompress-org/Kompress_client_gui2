import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "locales");
const languages = ["en", "sk", "cs"] as const;

function source(language: typeof languages[number]) {
  return readFileSync(resolve(root, language, "main.ftl"), "utf8");
}

function messages(input: string) {
  const result = new Map<string, string>();
  let key = "";
  for (const line of input.split(/\r?\n/)) {
    const match = /^([a-z][a-z0-9-]*)\s*=\s*(.*)$/.exec(line);
    if (match) {
      key = match[1];
      result.set(key, match[2]);
    } else if (key && line.trim() !== "" && !line.trimStart().startsWith("#")) {
      result.set(key, `${result.get(key)}\n${line}`);
    } else if (line.trim() === "") {
      key = "";
    }
  }
  return result;
}

function variables(value: string) {
  return [...new Set([...value.matchAll(/\{\s*\$([a-zA-Z][a-zA-Z0-9_-]*)/g)].map((match) => match[1]))].sort();
}

test("every Fluent locale has the same messages and variables", () => {
  const catalogues = Object.fromEntries(languages.map((language) => [language, messages(source(language))]));
  const expected = [...catalogues.en.keys()].sort();
  assert.ok(expected.length > 0);
  for (const language of languages.slice(1)) {
    assert.deepEqual([...catalogues[language].keys()].sort(), expected, `${language} keys differ from English`);
    for (const key of expected) {
      assert.deepEqual(variables(catalogues[language].get(key)!), variables(catalogues.en.get(key)!), `${language}.${key} variables differ from English`);
    }
  }
});
