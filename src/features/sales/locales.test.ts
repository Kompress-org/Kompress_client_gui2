import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";

test("Sales workflow translations parse and cover each state and action", () => {
  let expected: string[] | undefined;
  for (const language of ["en", "sk", "cs", "hu"]) {
    const source = readFileSync(new URL(`./locales/${language}.ftl`, import.meta.url), "utf8");
    const bundle = new FluentBundle(language);
    assert.deepEqual(bundle.addResource(new FluentResource(source)), []);
    const keys = [...source.matchAll(/^(sales-[a-z-]+) =/gm)].map(match => match[1]).sort();
    if (expected) assert.deepEqual(keys, expected); else expected = keys;
    for (const state of ["draft", "sent", "accepted", "confirmed", "cancelled"]) {
      assert.ok(bundle.hasMessage(`sales-state-${state}`)); assert.ok(bundle.hasMessage(`sales-action-${state}`));
    }
    for (const key of ["customer-missing", "customer-required", "total-missing", "total-calculation-warning", "complete-setup", "complete-setup-help", "contact-admin"]) {
      assert.ok(bundle.hasMessage(`sales-${key}`));
    }
  }
});
