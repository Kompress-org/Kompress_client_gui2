import { CatalogFeature, supportsCatalogFeature } from "./protocolEnums.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  AggregateOperation, ImportBatchStatus, LedgerEffectOperation, ManagedTableKind, ScriptDependencyKind,
  DocumentDataChangeKind, MoneyRounding, parseDocumentDataChangeKind, parseMoneyRounding,
  documentDataChangeKindLabel, moneyRoundingLabel,
  parseAggregateOperation, parseImportBatchStatus, parseLedgerEffectOperation, parseManagedTableKind,
} from "./protocolEnums.ts";
import { formScriptsFromResponse } from "../../records/lib/scripts.ts";

test("domain enum boundaries reject unspecified, unknown, and textual values", () => {
  for (const parse of [parseAggregateOperation, parseImportBatchStatus, parseLedgerEffectOperation, parseManagedTableKind]) {
    for (const invalid of [0, -1, 999, "1", "system", null, undefined, NaN]) {
      assert.throws(() => parse(invalid));
    }
  }
  assert.equal(parseManagedTableKind(2), ManagedTableKind.SystemEditable);
  assert.equal(parseManagedTableKind(3), ManagedTableKind.SystemLocked);
  assert.equal(parseImportBatchStatus(2), ImportBatchStatus.Succeeded);
});

function script(dependency: Record<string, unknown>) {
  return { scripts: [{ id: 1, enforcement: 0, dependencies: [{ target_table: "lines", column: "amount", ...dependency }] }] };
}

test("script dependencies decode distinct protobuf operation variants", () => {
  const aggregate = formScriptsFromResponse(script({
    dependency_type: ScriptDependencyKind.RelatedAggregate,
    operation: { AggregateOperation: AggregateOperation.Sum },
  }))[0].dependencies[0];
  assert.deepEqual(aggregate.kind, {
    kind: "relatedAggregate", operation: AggregateOperation.Sum, column: "amount", viaTable: "",
  });
  const ledger = formScriptsFromResponse(script({
    dependency_type: ScriptDependencyKind.LedgerEffect,
    operation: { LedgerOperation: LedgerEffectOperation.Add },
  }))[0].dependencies[0];
  assert.deepEqual(ledger.kind, { kind: "quantityEffect", operation: LedgerEffectOperation.Add, column: "amount" });
});

test("script dependencies reject mismatched, missing, and unknown operations", () => {
  for (const operation of [null, "sum", { AggregateOperation: 0 }, { AggregateOperation: 999 }, { LedgerOperation: 1 }, { AggregateOperation: 1, LedgerOperation: 1 }]) {
    assert.throws(() => formScriptsFromResponse(script({ dependency_type: ScriptDependencyKind.RelatedAggregate, operation })));
  }
  assert.throws(() => formScriptsFromResponse(script({ dependency_type: 999 })));
  assert.throws(() => formScriptsFromResponse(script({
    dependency_type: ScriptDependencyKind.ColumnAccess, operation: { AggregateOperation: 1 },
  })));
  assert.throws(() => formScriptsFromResponse(script({
    dependency_type: ScriptDependencyKind.RelatedAggregate, operation: { AggregateOperation: AggregateOperation.CountRows },
  })));
});

test("document change kinds reject unspecified and unknown wire values", () => {
  assert.equal(parseDocumentDataChangeKind(1), DocumentDataChangeKind.Generated);
  assert.equal(parseDocumentDataChangeKind(2), DocumentDataChangeKind.UserAdjustment);
  assert.equal(documentDataChangeKindLabel(DocumentDataChangeKind.Generated), "generated");
  assert.equal(documentDataChangeKindLabel(DocumentDataChangeKind.UserAdjustment), "user_adjustment");
  for (const value of [0, -1, 3, 999, "generated", "user_adjustment", "1", null, undefined, NaN]) {
    assert.throws(() => parseDocumentDataChangeKind(value));
  }
});

test("money rounding accepts exact zero and half-up, and rejects malformed values", () => {
  assert.equal(parseMoneyRounding(0), MoneyRounding.None);
  assert.equal(parseMoneyRounding(1), MoneyRounding.HalfUp);
  assert.equal(moneyRoundingLabel(MoneyRounding.None), "none");
  assert.equal(moneyRoundingLabel(MoneyRounding.HalfUp), "half_up");
  for (const value of [-1, 2, 999, "none", "half_up", "0", null, undefined, NaN]) {
    assert.throws(() => parseMoneyRounding(value));
  }
});

test("catalog features independently control supported operations", () => {
  for (const feature of Object.values(CatalogFeature)) {
    for (const requested of Object.values(CatalogFeature)) {
      assert.equal(supportsCatalogFeature({ catalog_features: [feature] }, requested), feature === requested);
    }
    assert.equal(supportsCatalogFeature({}, feature), false);
    assert.equal(supportsCatalogFeature({ catalog_features: [] }, feature), false);
    assert.equal(supportsCatalogFeature({ catalog_features: [0, 999] }, feature), false);
    assert.equal(supportsCatalogFeature({ catalog_features: [999, feature] }, feature), true);
  }
});

test("table kind does not grant catalog features", () => {
  const table = { table_kind: ManagedTableKind.Dynamic, catalog_features: [CatalogFeature.ColumnOptionAliases] };
  assert.equal(supportsCatalogFeature(table, CatalogFeature.ColumnOptionAliases), true);
  assert.equal(supportsCatalogFeature(table, CatalogFeature.ColumnRequired), false);
  assert.equal(supportsCatalogFeature(table, CatalogFeature.AddColumns), false);
});
