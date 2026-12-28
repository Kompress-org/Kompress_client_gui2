import assert from "node:assert/strict";
import test from "node:test";
import { importNeedsWarning, replacesCustomMapping, resetsImportOptions } from "./importSafety.ts";

test("CSV import warns for ignored positions, missing required columns or both", () => {
  for (const ignoredPositions of [[], [0]]) {
    for (const missingRequired of [[], ["total"]]) {
      assert.equal(importNeedsWarning({ ignoredPositions, missingRequired }), !!(ignoredPositions.length + missingRequired.length));
    }
  }
});

test("CSV remapping protects changed assignments, explicit omissions, defaults and link choices", () => {
  const initial = { name: 1, total: null };
  assert.equal(replacesCustomMapping(initial, initial, { name: null }), false);
  assert.equal(replacesCustomMapping(initial, { ...initial, total: 0 }, initial), true);
  assert.equal(replacesCustomMapping(initial, { ...initial, name: null }, initial), true);
  assert.equal(replacesCustomMapping(initial, { ...initial, name: null }, { name: null, total: 2 }), false);
  const fields = [{ key: "partner", moduleReference: false }, { key: "country", moduleReference: true }];
  assert.equal(resetsImportOptions(fields, { partner: "" }, { partner: { kind: "id" }, country: { kind: "key" } }), false);
  assert.equal(resetsImportOptions(fields, { partner: "0" }, {}), true);
  assert.equal(resetsImportOptions(fields, {}, { country: { kind: "column", column: "name" } }), true);
});
