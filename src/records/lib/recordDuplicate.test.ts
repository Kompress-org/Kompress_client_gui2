import assert from "node:assert/strict";
import test from "node:test";
import type { FieldDefinition, FormStateShape } from "./state.ts";
import { duplicateRecordForm } from "./recordDuplicate.ts";

function field(partial: Partial<FieldDefinition> & { dataKey: string }): FieldDefinition {
  return {
    originalDisplayName: partial.dataKey,
    displayName: partial.dataKey,
    dataType: "text",
    isLink: false,
    isComputed: false,
    ...partial,
  };
}

function makeForm(fields: FieldDefinition[], values: string[]): FormStateShape {
  return {
    id: "42",
    rowRevision: 7,
    profileName: "books",
    ownerProfile: "books",
    tableName: "invoices",
    isGlobal: false,
    totalCount: 10,
    currentPosition: 4,
    activeFilter: null,
    fields,
    values: [...values],
    baselineValues: [...values],
    hasUnsavedChanges: false,
    carry: { effective: [], defaults_changed: false },
    stickyValues: {},
    lastRowValues: {},
    linkDisplayMap: {},
    quantityLedgerFields: new Set(),
    serverOwnedFields: new Set(),
    referenceDisplayFields: new Set(),
    childReferenceFields: new Set(),
  };
}

test("duplicating a suspended row keeps the link IDs and requests fresh LOOKUP labels", () => {
  const source = makeForm([
    field({ dataKey: "customer", isLink: true, linkMode: 0 }),
    field({ dataKey: "product", isLink: true, linkMode: 1 }),
  ], ["42", "7"]);
  source.lookupsSuspended = true;
  source.linkDisplayMap = { 0: "Old name", 1: "Saved product" };
  source.hydratedLinkData = { customer: { id: "42", data: { name: "Old name" } } };
  const duplicate = duplicateRecordForm(source);
  assert.equal(duplicate.lookupsSuspended, false);
  assert.deepEqual(duplicate.values, ["42", "7"]);
  assert.deepEqual(duplicate.linkDisplayMap, { 1: "Saved product" });
  assert.equal(duplicate.hydratedLinkData, undefined);
  assert.equal(source.lookupsSuspended, true);
});

test("duplicateRecordForm copies editable values and links while excluding system, computed, ledger, and child fields", () => {
  const source = makeForm([
    field({ dataKey: "id", dataType: "serial" }),
    field({ dataKey: "customer_id", isLink: true, linkTargetTable: "customers" }),
    field({ dataKey: "customer_name", linkedValue: { linkColumn: "customer_id", sourceColumn: "name" } }),
    field({ dataKey: "description" }),
    field({ dataKey: "total", isComputed: true }),
    field({ dataKey: "stock_qty" }),
    field({ dataKey: "server_code" }),
    field({ dataKey: "lines", childReference: { profile: "books", table: "invoice_lines", column: "invoice_id" } }),
    field({ dataKey: "fx_mode", dataType: "exchange_rate_mode" }),
  ], ["42", "9", "Acme Corp", "Consulting", "1200.00", "15", "AUTO-9", "3", "manual"]);

  source.quantityLedgerFields.add(5);
  source.serverOwnedFields.add(6);
  source.childReferenceFields.add(7);
  source.linkDisplayMap = { 1: "Acme Corp" };

  const duplicate = duplicateRecordForm(source);

  assert.equal(duplicate.id, "");
  assert.equal(duplicate.rowRevision, 0);
  assert.equal(duplicate.currentPosition, 11);
  assert.equal(duplicate.values[0], ""); // id excluded
  assert.equal(duplicate.values[1], "9"); // link kept
  assert.equal(duplicate.linkDisplayMap[1], "Acme Corp"); // link display preserved
  assert.equal(duplicate.values[2], ""); // linkedValue excluded
  assert.equal(duplicate.values[3], "Consulting"); // editable text kept
  assert.equal(duplicate.values[4], ""); // computed excluded
  assert.equal(duplicate.values[5], "0"); // quantity ledger reset
  assert.equal(duplicate.values[6], ""); // server-owned excluded
  assert.equal(duplicate.values[7], "empty"); // child ref reset
  assert.equal(duplicate.values[8], "manual"); // editable exchange_rate_mode kept
  assert.equal(duplicate.hasUnsavedChanges, true);
  assert.equal(duplicate.autofilledValues, undefined);

  // Source remains untouched.
  assert.equal(source.id, "42");
  assert.equal(source.values[0], "42");
});

test("duplicateRecordForm keeps filter-locked values intact", () => {
  const source = makeForm([
    field({ dataKey: "invoice_id", isLink: true, linkTargetTable: "invoices" }),
    field({ dataKey: "item" }),
  ], ["10", "Widget"]);
  source.id = "100";
  source.tableName = "invoice_lines";
  source.activeFilter = { freeQuery: "", lockedValues: { invoice_id: "55" } };

  const duplicate = duplicateRecordForm(source);
  assert.equal(duplicate.values[0], "55");
  assert.equal(duplicate.values[1], "Widget");
});
