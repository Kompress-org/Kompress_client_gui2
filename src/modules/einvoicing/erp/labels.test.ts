import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { inputs } from "./draft.ts";

test("invoice labels and errors resolve in each catalogue with translated VAT references", () => {
  const keys = readFileSync(new URL("./labels.ts", import.meta.url), "utf8");
  const expected = new Set<string>();
  for (const locale of ["en", "sk", "cs", "hu"]) {
    const source = readFileSync(new URL("../../../i18n/locales/" + locale + "/main.ftl", import.meta.url), "utf8");
    const bundle = new FluentBundle(locale, { useIsolating: false });
    assert.deepEqual(bundle.addResource(new FluentResource(source)), []);
    const ids = new Set([...source.matchAll(/^(erp-[a-z0-9-]+) =/gm)].map(match => match[1]));
    if (!expected.size) ids.forEach(id => expected.add(id));
    assert.deepEqual(ids, expected);
    for (const field of new Set(Object.values(inputs).flat())) {
      if (field === "IBAN") continue;
      const key = "erp-field-" + field.toLowerCase().replaceAll(" ", "-");
      assert.ok(keys.includes(JSON.stringify(key)) && bundle.hasMessage(key), locale + " " + field);
    }
    for (const count of [1, 2]) {
      const errors: Error[] = [];
      const review = bundle.formatPattern(bundle.getMessage("erp-review")!.value!, { count, id: "10" }, errors);
      assert.deepEqual(errors, []);
      if (locale === "en") assert.ok(review.includes(count === 1 ? "1 line." : "2 lines."));
    }
    assert.ok(bundle.formatPattern(bundle.getMessage("erp-exemption")!.value!).includes("(BT-120)"));
  }
});
