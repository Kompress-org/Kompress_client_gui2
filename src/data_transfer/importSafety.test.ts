import assert from "node:assert/strict";
import test from "node:test";
import { importContractChange, importNeedsWarning, replacesCustomMapping, resetsImportOptions } from "./importSafety.ts";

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

test("a changed or replaced table is told apart from every other import error", () => {
  const refused = (reason: string) => ({ kind: "app", code: null, reason, message_key: "import-contract-changed", args: { table: "Orders" } });
  for (const change of ["changed", "replaced"] as const) {
    assert.equal(importContractChange(refused(`import-contract-${change}`)), change);
    assert.equal(importContractChange(JSON.stringify(refused(`import-contract-${change}`))), change);
  }
  for (const other of [
    refused("import-contract-renamed"), { kind: "grpc", code: 9, reason: "row-stale" }, { reason: "import-contract-changed" },
    "Table 'Orders' changed after the mapping was prepared", new Error("changed"), null, undefined,
  ]) assert.equal(importContractChange(other), null);
});
