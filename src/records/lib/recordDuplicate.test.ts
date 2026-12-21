import assert from "node:assert/strict";
import test from "node:test";
import type { FieldDefinition, FormStateShape } from "./state.ts";
import { CompanionRole as Role } from "../../modules/exchange_rates/rateFields.ts";
import { markManualValue, pendingValueModes, resetValueOverride } from "./computedScripts.ts";
import { duplicateCounts, duplicateInputs, duplicateRecordForm, duplicateRequestSource, initialDuplicateOptions, movementDelta } from "./recordDuplicate.ts";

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

test("the editor shows a mode change even when both values are 15", () => {
  const fields = [field({ dataKey: "discount", overridableScript: true })];
  const manual = { discount: { intent: "manual", baseline: "automatic", expected: "15", actual: "15" } } as const;
  assert.deepEqual(pendingValueModes(fields, { discount: { intent: "omitted", baseline: "manual" } }), []);
  assert.deepEqual(pendingValueModes(fields, { discount: { intent: "reset", baseline: "manual" } }), [
    { column: "discount", before: "manual", after: "calculated" },
  ]);
  assert.deepEqual(pendingValueModes(fields, manual), [
    { column: "discount", before: "calculated", after: "manual" },
  ]);
  assert.deepEqual(pendingValueModes(fields, { discount: { intent: "omitted", baseline: "automatic" } }), []);
});

function makeForm(fields: FieldDefinition[], values: string[]): FormStateShape {
  return {
    id: "42",
    rowRevision: "7",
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
  assert.equal(duplicate.rowRevision, "0");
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

test("an empty parent still has a pending duplicate and keeps the original 64-bit ID", () => {
  const source = makeForm([field({ dataKey: "lines", childReference: {
    profile: "books", table: "lines", column: "invoice",
  } })], ["3"]);
  source.id = "9223372036854775807";
  source.rowRevision = "9007199254740993";
  source.createOperation = { id: "original-operation", created_at: "2026-12-17T10:00:00Z" };
  const duplicate = duplicateRecordForm(source);
  assert.deepEqual(duplicate.duplicateSource, { id: source.id, revision: "9007199254740993" });
  assert.equal(duplicate.hasUnsavedChanges, true);
  assert.equal(duplicate.createOperation, undefined);
  assert.equal(duplicate.values[0], "empty");
  assert.equal(duplicateRecordForm(source, false).duplicateSource, undefined);
});

test("a renamed editable phone extension survives the draft while calculated companions stay derived", () => {
  const draft = duplicateRecordForm(makeForm([
    field({ dataKey: "Phone", dataType: "phone" }),
    field({ dataKey: "Klapka", dataType: "phone_extension", generatedFrom: "Phone" }),
    field({ dataKey: "Country", dataType: "phone_country", generatedFrom: "Phone", isComputed: true }),
  ], ["+421905123456", "104", "SK"]));
  assert.equal(draft.values[1], "104");
  assert.deepEqual(duplicateInputs(draft, { Phone: draft.values[0], Klapka: "205", Country: "SK" }), {
    Phone: "+421905123456", Klapka: "205",
  });
});

test("preview and confirmation use edited inputs and leave derived values to the server", () => {
  const source = makeForm([
    field({ dataKey: "number", columnInfo: { unique: true } as FieldDefinition["columnInfo"] }),
    field({ dataKey: "buyer", isLink: true }),
    field({ dataKey: "name", linkedValue: { linkColumn: "buyer", sourceColumn: "name" } }),
    field({ dataKey: "balance" }),
    field({ dataKey: "total", isComputed: true }),
  ], ["A001", "7", "Original", "10", "15"]);
  source.quantityLedgerFields.add(3);
  const duplicate = duplicateRecordForm(source);
  assert.equal(duplicate.values[0], "");
  assert.deepEqual(duplicateInputs(duplicate, {
    number: "A002", buyer: "8", name: "Original", balance: "10", total: "15", id: "42",
  }), { number: "A002", buyer: "8" });
  assert.equal(source.values[0], "A001");
});

test("a copied batch inherits the manual value until explicitly replaced or reset", () => {
  const source = makeForm([field({ dataKey: "Sarza",
    linkedValue: { linkColumn: "Karta", sourceColumn: "Sarza", overridable: true },
  })], ["negotiated"]);
  source.valueOverrides = { Sarza: { intent: "omitted", baseline: "manual", savedExpected: "original", expected: "original", actual: "negotiated" } };
  const draft = duplicateRecordForm(source);
  const inputs = () => duplicateInputs(draft, {});
  assert.equal(draft.values[0], "negotiated");
  assert.deepEqual(inputs(), {});
  draft.values[0] = "replacement";
  markManualValue(draft, 0);
  assert.deepEqual(inputs(), { Sarza: { mode: "manual", value: "replacement" } });
  draft.values[0] = "";
  markManualValue(draft, 0);
  assert.deepEqual(inputs(), { Sarza: { mode: "manual", value: "" } });
  resetValueOverride(draft, 0);
  assert.deepEqual(inputs(), { Sarza: { mode: "automatic" } });
  assert.equal(source.values[0], "negotiated");
});

test("duplicate keeps a fresh manual script edit before preview, including an explicit empty input", () => {
  const duplicate = duplicateRecordForm(makeForm([
    field({ dataKey: "discount", dataType: "int", overridableScript: true }),
    field({ dataKey: "strict", isComputed: true }),
  ], ["10", "20"]));
  assert.deepEqual(duplicate.values, ["", ""]);
  for (const value of ["15", ""]) {
    duplicate.values[0] = value;
    markManualValue(duplicate, 0);
    assert.deepEqual(duplicateInputs(duplicate, { discount: value, strict: "20" }), { discount: { mode: "manual", value } });
  }
});

test("duplicate inherits manual scripts, recalculates automatic values and sends resets explicitly", () => {
  const source = makeForm([
    field({ dataKey: "manual", overridableScript: true }),
    field({ dataKey: "automatic", overridableScript: true }),
  ], ["15", "10"]);
  source.valueOverrides = {
    manual: { intent: "omitted", baseline: "manual", actual: "15", expected: "10", overriddenAt: "2026-12-01T12:00:00Z" },
    automatic: { intent: "omitted", baseline: "automatic" },
  };
  const draft = duplicateRecordForm(source);
  const original = draft.duplicateSource!;
  assert.deepEqual(draft.values, ["15", ""]);
  assert.deepEqual(duplicateInputs(draft, { manual: "15", automatic: "10" }), {});
  assert.deepEqual(duplicateRequestSource(original), { id: "42", revision: "7" });
  draft.values[0] = "17";
  markManualValue(draft, 0);
  assert.deepEqual(duplicateInputs(draft, {}), { manual: { mode: "manual", value: "17" } });
  resetValueOverride(draft, 0);
  assert.deepEqual(duplicateInputs(draft, { manual: "10" }), { manual: { mode: "automatic" } });
  assert.equal(source.valueOverrides.manual.actual, "15");
});

test("unchanged instants are inherited but a newly entered local time is submitted", () => {
  const local = "2026-10-25T02:30:00";
  const source = makeForm([field({ dataKey: "arrival", dataType: "INSTANT" })], [local]);
  const duplicate = duplicateRecordForm(source);
  assert.deepEqual(duplicateInputs(duplicate, { arrival: local }), {});
  assert.deepEqual(duplicateInputs(duplicate, { arrival: "2026-10-25T03:30:00" }), { arrival: "2026-10-25T03:30:00" });
  assert.deepEqual(duplicateInputs(duplicate, { arrival: "" }), { arrival: "" });
});

function rateDraft(mode: string, inherited = false) {
  const generatedFrom = "Sale";
  const conversion = { column: "", rate_column: "Sale", ledger_postings: [] };
  return makeForm([
    field({ dataKey: "Net", conversion }),
    field({ dataKey: "Tax", conversion }),
    field({ dataKey: "Choice", generatedFrom, generatedRole: Role.RateMode, dataType: "exchange_rate_mode" }),
    field({ dataKey: "Publication", generatedFrom, generatedRole: Role.RateDate }),
    field({ dataKey: "Quote", generatedFrom, generatedRole: Role.Rate, isLink: true }),
    field({ dataKey: "EUR", generatedFrom: "Net", generatedRole: Role.Converted }),
    field({ dataKey: "Proof", generatedFrom: "Tax", generatedRole: Role.Conversion, isLink: true }),
    field({ dataKey: "Sale", isComputed: true, exchangeRate: {
      date_column: inherited ? "" : "Day", target_currency: "EUR", source_currency: "USD", source_currency_column: "",
      owner_rate_column: inherited ? "Invoice" : "",
    } }),
  ], ["10.00", "2.00", mode, "2026-12-11", "9007199254740993", "8.00", "9223372036854775807", "99"]);
}

test("rate review copies only active selector inputs and drops outputs from the draft and the wire", () => {
  for (const mode of ["none", "rate", "date", "date_and_rate"]) {
    const source = rateDraft(mode);
    const draft = duplicateRecordForm(source);
    const dated = mode === "date" || mode === "date_and_rate";
    const custom = mode === "rate" || mode === "date_and_rate";
    assert.deepEqual(draft.values, ["10.00", "2.00", mode, dated ? "2026-12-11" : "", custom ? "9007199254740993" : "", "", "", ""]);
    const payload = Object.fromEntries(source.fields.map(({ dataKey }, i) => [dataKey, source.values[i]]));
    assert.deepEqual(duplicateInputs(draft, payload), {
      Net: "10.00", Tax: "2.00", Choice: mode,
      ...(dated ? { Publication: "2026-12-11" } : {}), ...(custom ? { Quote: "9007199254740993" } : {}),
    });
  }
});

test("rate review uses the edited mode when a duplicate requests a specific date", () => {
  const draft = duplicateRecordForm(rateDraft("none"));
  const data = { Choice: "date", Publication: "2026-12-10" };
  assert.deepEqual(duplicateInputs(draft, data), data);
  assert.deepEqual(duplicateInputs(draft, { ...data, Choice: "none" }), { Choice: "none" });
});

test("rate review keeps inherited selectors and proof out of locked duplicate filters", () => {
  const source = rateDraft("date_and_rate", true);
  const lockedValues = { Choice: "rate", Quote: "42", Proof: "84", EUR: "8.00" };
  source.activeFilter = { freeQuery: "", lockedValues };
  const draft = duplicateRecordForm(source);
  assert.deepEqual(draft.values, ["10.00", "2.00", "none", "", "", "", "", ""]);
  assert.deepEqual(duplicateInputs(draft, lockedValues), {});
});

test("review counts include nested rows with repeating IDs but exclude omitted posting branches", () => {
  assert.deepEqual(initialDuplicateOptions, { include_posting_children: false, refresh_copied: false });
  const counts = duplicateCounts({ preview_token: "tree", omitted: [{ table_name: "receipts", count: 2 }], rows: [
    { table_name: "invoices", id: "1", changes: [], movements: [], conversions: [] },
    { table_name: "lines", id: "1", changes: [], movements: [], conversions: [] },
    { table_name: "lines", id: "2", changes: [], movements: [], conversions: [] },
    { table_name: "discounts", id: "1", changes: [], movements: [], conversions: [] },
  ] });
  assert.deepEqual(Array.from(counts), [["invoices", 1], ["lines", 2], ["discounts", 1]]);
});

test("posting review shows the direction, exact decimals and currency", () => {
  assert.equal(movementDelta({ Decimal: "100" }), "+100");
  assert.equal(movementDelta({ Decimal: "-9007199254740993.0001" }), "-9007199254740993.0001");
  assert.equal(movementDelta({ Money: { amount: "-12.50", currency: "EUR" } }), "-12.50 EUR");
  assert.equal(movementDelta({ Money: { amount: "20.000", currency: "KWD" } }), "+20.000 KWD");
});

test("a local duplicate without a server source resubmits inherited overrides and deliberate filter values", () => {
  const source = makeForm([
    field({ dataKey: "batch", linkedValue: { linkColumn: "card", sourceColumn: "batch", overridable: true } }),
    field({ dataKey: "total", overridableScript: true }),
  ], ["saved", "15"]);
  source.valueOverrides = {
    batch: { intent: "omitted", baseline: "manual" },
    total: { intent: "omitted", baseline: "automatic" },
  };
  source.activeFilter = { freeQuery: "", lockedValues: { total: "15" } };
  const draft = duplicateRecordForm(source, false);
  assert.deepEqual(duplicateInputs(draft, {}), {
    batch: { mode: "manual", value: "saved" },
    total: { mode: "manual", value: "15" },
  });
});
