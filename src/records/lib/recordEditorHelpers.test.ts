import assert from "node:assert/strict";
import test from "node:test";
import {
  conflictClassificationKey,
  keyedValues,
  recordCanvasSegments,
  recordFilterSummary,
  rowCurrencySources,
  snapshotFieldKeys,
  valuesFromRow,
} from "./recordEditorHelpers.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";

function field(overrides: Partial<FieldDefinition> & { dataKey: string }): FieldDefinition {
  return {
    displayName: overrides.dataKey,
    originalDisplayName: overrides.dataKey,
    dataType: "text",
    isLink: false,
    isComputed: false,
    ...overrides,
  };
}

function minimalForm(fields: FieldDefinition[], values: string[]): FormStateShape {
  return {
    profileName: "demo",
    ownerProfile: "demo",
    isGlobal: false,
    tableName: "invoices",
    id: "42",
    rowRevision: "3",
    fields,
    values,
    baselineValues: [...values],
    linkDisplayMap: {},
    resolvedLinks: {},
    valueOverrides: {},
    stickyValues: {},
    lastRowValues: {},
    companyQueries: {},
    carry: { effective: [], defaults_changed: false },
    activeFilter: null,
    currentPosition: 1,
    totalCount: 1,
    hasUnsavedChanges: false,
    quantityLedgerFields: new Set(),
    childReferenceFields: new Set(),
    serverOwnedFields: new Set(),
    referenceDisplayFields: new Set(),
  };
}

test("recordCanvasSegments splits plain text, selection range, and caret accurately", () => {
  assert.deepEqual(recordCanvasSegments("", 0, Infinity, Infinity), [
    { start: 0, text: "\u00a0", kind: "caret" },
  ]);
  assert.deepEqual(recordCanvasSegments("hello", 2, Infinity, Infinity), [
    { start: 0, text: "he", kind: "plain" },
    { start: 2, text: "l", kind: "caret" },
    { start: 3, text: "lo", kind: "plain" },
  ]);
  assert.deepEqual(recordCanvasSegments("hello", 5, 1, 3), [
    { start: 0, text: "h", kind: "plain" },
    { start: 1, text: "ell", kind: "selection" },
    { start: 4, text: "o", kind: "plain" },
    { start: 5, text: "\u00a0", kind: "caret" },
  ]);
  assert.deepEqual(recordCanvasSegments("abcd", null, 1, 2), [
    { start: 0, text: "a", kind: "plain" },
    { start: 1, text: "bc", kind: "selection" },
    { start: 3, text: "d", kind: "plain" },
  ]);
});

test("recordFilterSummary formats free query, column, linked, and child filters", () => {
  assert.equal(recordFilterSummary({ query: "", fields: [] }), "");
  assert.equal(recordFilterSummary({
    query: "acme",
    fields: [
      { kind: "column", column: "customer", value: "7", exact: true, display: "Acme Corp" },
      { kind: "linked", column: "city", value: "Prague" },
      { kind: "child", table: "lines", column: "sku", value: "SKU-1" },
    ],
  }), "acme · customer: Acme Corp · city: Prague · lines: SKU-1");
});

test("snapshotFieldKeys excludes system, computed, child, ledger, and reference-display fields while keeping the row's currency", () => {
  const fields = [
    field({ dataKey: "code" }),
    field({ dataKey: "__internal" }),
    field({ dataKey: "children", childReference: { profile: "demo", table: "lines", column: "parent" } }),
    field({ dataKey: "computed_plain", isComputed: true }),
    field({ dataKey: "sourced_ccy", isComputed: true, sourcedCurrency: true }),
    field({ dataKey: "source_ccy", isComputed: true, sourceCurrency: true }),
    field({ dataKey: "qty_ledger" }),
    field({ dataKey: "server_owned" }),
    field({ dataKey: "ref_display" }),
  ];
  const form = minimalForm(fields, fields.map(() => ""));
  form.quantityLedgerFields.add(6);
  form.serverOwnedFields.add(4);
  form.serverOwnedFields.add(5);
  form.serverOwnedFields.add(7);
  form.referenceDisplayFields.add(8);

  assert.deepEqual(snapshotFieldKeys(form), ["code", "sourced_ccy", "source_ccy"]);
});

test("keyedValues and valuesFromRow extract clean string maps and ignore child/internal fields", () => {
  const fields = [
    field({ dataKey: "name" }),
    field({ dataKey: "amount" }),
    field({ dataKey: "__meta" }),
    field({ dataKey: "items", childReference: { profile: "demo", table: "items", column: "invoice" } }),
  ];
  const form = minimalForm(fields, ["Invoice 1", "100.00", "skip", "3"]);
  assert.deepEqual(keyedValues(form, form.values, ["name", "amount"]), { name: "Invoice 1", amount: "100.00" });
  assert.deepEqual(
    valuesFromRow(fields, { name: "Invoice 2", amount: 250, __meta: "ignored", items: "9" }),
    ["Invoice 2", "250", "", ""],
  );
});

test("rowCurrencySources keys entries by id, rowRevision, and currency column", () => {
  const fields = [field({ dataKey: "partner" }), field({ dataKey: "currency" })];
  const form = minimalForm(fields, ["12", "EUR"]);
  assert.deepEqual(
    rowCurrencySources(form, [{ link: "partner", currency: "currency" } as any]),
    { "42:3:currency": { link: "12", currency: "EUR" } },
  );
});

for (const fill of ["DefaultFromSource", "LockedToSource"] as const) {
  const source = { link: "partner", currency: "currency", amounts: ["amount"], fill };
  const fields = [field({ dataKey: "partner" }), field({ dataKey: "currency" }), field({ dataKey: "amount" })];

  test(`rowCurrencySources leaves a prefilled link without a currency on a new row to be followed (${fill})`, () => {
    const form = { ...minimalForm(fields, ["12", "", ""]), id: "", rowRevision: "0" as const };
    assert.deepEqual(rowCurrencySources(form, [source]), {});
  });

  test(`rowCurrencySources keeps the currency a new row already shows (${fill})`, () => {
    const form = { ...minimalForm(fields, ["12", "USD", ""]), id: "", rowRevision: "0" as const };
    assert.deepEqual(rowCurrencySources(form, [source]), { ":0:currency": { link: "12", currency: "USD" } });
  });

  test(`rowCurrencySources does not follow the unchanged link of a saved row without a currency (${fill})`, () => {
    const form = minimalForm(fields, ["12", "", ""]);
    assert.deepEqual(rowCurrencySources(form, [source]), { "42:3:currency": { link: "12", currency: "" } });
  });
}

test("rowCurrencySources waits for a link on a new row that has none", () => {
  const form = { ...minimalForm([field({ dataKey: "partner" }), field({ dataKey: "currency" })], ["", ""]), id: "", rowRevision: "0" as const };
  assert.deepEqual(
    rowCurrencySources(form, [{ link: "partner", currency: "currency" } as any]),
    { ":0:currency": { link: "", currency: "" } },
  );
});

test("conflictClassificationKey maps every classification to its Fluent key", () => {
  assert.equal(conflictClassificationKey("mine-only"), "ui-only-your-draft-changed");
  assert.equal(conflictClassificationKey("server-only"), "ui-only-the-server-changed");
  assert.equal(conflictClassificationKey("identical-concurrent"), "ui-same-value-on-both-sides");
  assert.equal(conflictClassificationKey("divergent"), "ui-choose-a-value");
  assert.equal(conflictClassificationKey("server-refreshed"), "ui-server-owned-value");
  assert.equal(conflictClassificationKey("unchanged"), "ui-unchanged");
});
