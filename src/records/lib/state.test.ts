import assert from "node:assert/strict";
import test from "node:test";
import { buildRecordFieldDefinitions } from "./recordFields.ts";
import { CompanionRole, conversionInputLocked } from "../../modules/exchange_rates/currencyConversion.ts";
import { carrySourceFromSavedRow } from "../../tables/lib/carrySource.ts";
import { applyCarryMappings, beginNewRow, createEmptyFormState, hasUnsavedChangesBeyondFilterLock, hasUserEdits, markAutofilled, nextRowFromCommitted, recomputeUnsavedChanges, resetToEmpty, setFieldValue, type FormStateShape } from "./state.ts";
import { currencySourcesOf, layOutMoneyFields } from "./moneyLayout.ts";

test("source currency is laid out after its link without a stored currency column", () => {
  const definitions = buildRecordFieldDefinitions([
    { name: "Amount", field_type: "money", data_type: "NUMERIC", currency_column: "Currency", currency_fill: 3, currency_source_link: "Account" },
    { name: "Account", field_type: "account", data_type: "TEXT", account_number: true },
  ]);
  const structure = {
    money_groups: [{ currency: { kind: "source", name: "Currency" }, amounts: ["Amount"], source_link: "Account", fill: "LockedToSource" }],
    field_layout: [{ kind: "column", value: "Account" }, { kind: "source_currency", value: "Currency" }, { kind: "column", value: "Amount" }],
  };
  const fields = layOutMoneyFields(definitions, structure);
  assert.deepEqual(fields.map((field) => field.dataKey), ["Account", "Currency", "Amount"]);
  assert.equal(fields[1].displayName, "Currency");
  assert.equal(fields[1].sourceCurrency, true);
  assert.equal(fields[1].isComputed, true);
  assert.equal(fields[1].currencyChoice, undefined);
  assert.equal(fields[1].sourcedCurrency, undefined);
  assert.deepEqual(currencySourcesOf(structure), [{ currency: "Currency", link: "Account", amounts: ["Amount"], fill: "LockedToSource" }]);
});

test("an inserted row is the carry source for Save & next", () => {
  const draft = {
    id: "",
    fields: [{ dataKey: "description" }],
    values: ["saved value"],
  } as FormStateShape;
  const inserted = { ...draft, id: "41" };

  assert.equal(carrySourceFromSavedRow(draft), null);
  assert.deepEqual(carrySourceFromSavedRow(inserted), { description: "saved value" });
});

test("Save & next creates a new row carrying the inserted row", () => {
  const committed = createEmptyFormState("profile", "orders", [{
    originalDisplayName: "Description",
    displayName: "Description",
    dataKey: "description",
    dataType: "text",
    isLink: false,
    isComputed: false,
  }], { carry: { effective: [{ destination: { kind: "this" }, fields: { description: { rule: "copy", source: "description" } } }], defaults_changed: false } });
  committed.id = "41";
  committed.values[0] = "saved value";

  const next = nextRowFromCommitted(committed);

  assert.equal(next.id, "");
  assert.equal(next.values[0], "saved value");
  assert.deepEqual(next.lastRowValues, { description: "saved value" });
});


test("new rows default exchange rate mode to automatic, including after reset", () => {
  const state = createEmptyFormState("profile", "orders", [{
    originalDisplayName: "Rate choice", displayName: "Rate choice", dataKey: "choice",
    dataType: "exchange_rate_mode", isLink: false, isComputed: false,
  }]);
  assert.deepEqual(state.values, ["automatic"]);
  assert.deepEqual(state.baselineValues, ["automatic"]);
  state.values[0] = "manual";
  resetToEmpty(state);
  assert.deepEqual(state.values, ["automatic"]);
  assert.deepEqual(state.baselineValues, ["automatic"]);
});


test("source currency conversion inputs include the source link without a currency column", () => {
  const fields = buildRecordFieldDefinitions([
    { name: "Amount", field_type: "money", data_type: "NUMERIC", currency_column: "Currency", currency_fill: 3, currency_source_link: "Account" },
    { name: "Account", field_type: "account", data_type: "TEXT", account_number: true },
  ]);
  assert.deepEqual(fields.find((field) => field.dataKey === "Amount")?.conversionInputs, ["Currency", "Account"]);
  assert.equal(fields.some((field) => field.dataKey === "Currency"), false);
});

test("structure roles preserve aliased conversion relationships and logical mode types", () => {
  const fields = buildRecordFieldDefinitions([
    { name: "Amount", field_type: "money", data_type: "NUMERIC", currency_column: "Currency" },
    { name: "Currency", field_type: "currency", data_type: "TEXT" },
    { name: "Day", field_type: "date", data_type: "DATE" },
    { name: "Evidence", field_type: "link(conversions)", link_target: "conversions", data_type: "BIGINT",
      generated_from: "Amount", generated_role: CompanionRole.Conversion, read_only: true },
    { name: "Invoice", field_type: "exchange_rate", data_type: "BIGINT" },
    { name: "Choice", field_type: "exchange_rate_mode", data_type: "TEXT",
      generated_from: "Invoice", generated_role: CompanionRole.RateMode },
  ], { tables: [{ name: "orders", columns: [{ name: "Amount", field_type: "money",
    conversion: { column: "", rate_column: "Invoice", ledger_postings: [] } }, { name: "Invoice", exchange_rate: {
      date_column: "Day", target_currency: "EUR", source_currency_column: "Currency", source_currency: "", owner_rate_column: "",
    } }] }] }, "orders");
  const choice = fields.find((field) => field.dataKey === "Choice")!;
  assert.equal(choice.dataType, "exchange_rate_mode");
  assert.equal(choice.generatedRole, CompanionRole.RateMode);
  assert.equal(choice.generatedFrom, "Invoice");
  assert.equal(fields.find(field => field.dataKey === "Invoice")?.isLink, false);
  const read = (key: string) => key === "Evidence" ? "42" : "";
  for (const field of fields) assert.equal(conversionInputLocked(fields, field, read), ["Invoice", "Evidence"].includes(field.dataKey));
});

test("hasUnsavedChangesBeyondFilterLock ignores auto-filled locked parent FK on a new row", () => {
  const state = createEmptyFormState("profile", "order_items", [
    { originalDisplayName: "Order", displayName: "Order", dataKey: "orders_id", dataType: "bigint", isLink: true, isComputed: false },
    { originalDisplayName: "Note", displayName: "Note", dataKey: "note", dataType: "text", isLink: false, isComputed: false },
  ]);
  state.activeFilter = { freeQuery: "", lockedValues: { orders_id: "42" } };
  beginNewRow(state);
  assert.equal(state.hasUnsavedChanges, true);
  assert.equal(hasUnsavedChangesBeyondFilterLock(state), false);

  setFieldValue(state, 1, "typed by user", true);
  assert.equal(hasUnsavedChangesBeyondFilterLock(state), true);

  setFieldValue(state, 1, "", true);
  assert.equal(hasUnsavedChangesBeyondFilterLock(state), false);

  state.id = "99";
  assert.equal(hasUnsavedChangesBeyondFilterLock(state), true);
});

test("a new row the app filled has no user edits until the user changes it", () => {
  const state = createEmptyFormState("profile", "order_items", [
    { originalDisplayName: "Order", displayName: "Order", dataKey: "orders_id", dataType: "bigint", isLink: true, isComputed: false },
    { originalDisplayName: "Note", displayName: "Note", dataKey: "note", dataType: "text", isLink: false, isComputed: false },
  ]);
  beginNewRow(state);
  applyCarryMappings(state, { orders_id: { rule: "copy", source: "id" } }, { id: "42" });
  markAutofilled(state);
  assert.equal(state.values[0], "42");
  assert.equal(state.hasUnsavedChanges, true);
  assert.equal(hasUserEdits(state), false);

  setFieldValue(state, 1, "typed by user", true);
  assert.equal(hasUserEdits(state), true);

  setFieldValue(state, 1, "", true);
  assert.equal(hasUserEdits(state), false);

  setFieldValue(state, 0, "7", true);
  assert.equal(hasUserEdits(state), true);

  state.id = "99";
  setFieldValue(state, 0, "42", true);
  assert.equal(hasUserEdits(state), true);
});

test("strict and un-overridden overridable script targets on a new row never count as user edits", () => {
  const state = createEmptyFormState("profile", "order_items", [
    { originalDisplayName: "Order", displayName: "Order", dataKey: "orders_id", dataType: "bigint", isLink: true, isComputed: false },
    { originalDisplayName: "Qty", displayName: "Qty", dataKey: "qty", dataType: "integer", isLink: false, isComputed: false },
    { originalDisplayName: "Strict total", displayName: "Strict total", dataKey: "strict_total", dataType: "numeric", isLink: false, isComputed: true },
    { originalDisplayName: "Total", displayName: "Total", dataKey: "total", dataType: "numeric", isLink: false, isComputed: false, overridableScript: true },
  ]);
  beginNewRow(state);

  // Script preview calculates "0" on an untouched new row -> stays completely clean.
  state.values[2] = "0";
  state.values[3] = "0";
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, false);
  assert.equal(hasUserEdits(state), false);

  // User types a value then deletes it back while script fields are cleared to "" -> immediately clean again.
  setFieldValue(state, 1, "5", true);
  state.values[2] = "";
  state.values[3] = "";
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, true);
  assert.equal(hasUserEdits(state), true);

  setFieldValue(state, 1, "", true);
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, false);
  assert.equal(hasUserEdits(state), false);

  // Explicit override on an overridable script target DOES count as a user edit.
  state.values[3] = "9";
  state.valueOverrides = { total: { intent: "manual", baseline: "automatic", expected: "0", liveExpected: "0" } };
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, true);
  assert.equal(hasUserEdits(state), true);

  // Resetting the override back to calculated "0" clears unsaved state even if baseline was "".
  state.values[3] = "0";
  state.valueOverrides = { total: { intent: "automatic", baseline: "automatic" } };
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, false);
  assert.equal(hasUserEdits(state), false);

  // On a filter-locked / carried new row, script-calculated "0" still has no user edits and does not block clearing the filter.
  state.activeFilter = { freeQuery: "", lockedValues: { orders_id: "42" } };
  beginNewRow(state);
  state.values[2] = "0";
  state.values[3] = "0";
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, true);
  assert.equal(hasUserEdits(state), false);
  assert.equal(hasUnsavedChangesBeyondFilterLock(state), false);
});

test("resetting a stored override on an existing row stays dirty so it can be saved", () => {
  const state = createEmptyFormState("profile", "order_items", [
    { originalDisplayName: "Qty", displayName: "Qty", dataKey: "qty", dataType: "integer", isLink: false, isComputed: false },
    { originalDisplayName: "Total", displayName: "Total", dataKey: "total", dataType: "numeric", isLink: false, isComputed: false, overridableScript: true },
  ]);
  state.id = "42";
  state.values = ["5", "9"];
  state.baselineValues = ["5", "9"];
  state.valueOverrides = { total: { intent: "omitted", baseline: "manual", expected: "10", actual: "9", overriddenAt: "2026-11-21T00:00:00Z" } };
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, false);

  state.values[1] = "10";
  state.valueOverrides = { total: { intent: "reset", baseline: "manual" } };
  recomputeUnsavedChanges(state);
  assert.equal(state.hasUnsavedChanges, true);
  assert.equal(hasUserEdits(state), true);
});
