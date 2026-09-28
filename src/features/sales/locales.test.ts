import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";

test("Sales translations parse in every supported language and expose the same messages", () => {
  let expected: string[] | undefined;
  for (const language of ["en", "sk", "cs"]) {
    const source = readFileSync(new URL(`./locales/${language}.ftl`, import.meta.url), "utf8");
    const bundle = new FluentBundle(language);
    assert.deepEqual(bundle.addResource(new FluentResource(source)), []);
    const ids = [...source.matchAll(/^([a-z][a-z0-9-]*) =/gm)].map(v => v[1]).sort();
    assert.equal(ids.length, new Set(ids).size);
    if (expected) assert.deepEqual(ids, expected); else expected = ids;
    for (const id of ids) {
      const message = bundle.getMessage(id);
      assert.ok(message?.value, `${language}: ${id}`);
      assert.ok(bundle.formatPattern(message.value).length > 0);
    }
    for (const id of ["sales-unit-price", "sales-valid-until", "sales-promised-date", "sales-action-8", "sales-role-11"]) assert.ok(bundle.hasMessage(id));
  }
});
