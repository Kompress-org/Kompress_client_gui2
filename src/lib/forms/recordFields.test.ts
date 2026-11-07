import assert from "node:assert/strict";
import test from "node:test";
import { buildRecordFieldDefinitions } from "./recordFields.ts";
import { createEmptyFormState, setFieldValue } from "./state.ts";

const columns = [{ name: "Price", field_type: "numeric" }, { name: "Supplier row", field_type: "link(prices)" },
  { name: "Unrelated", field_type: "text" }, { name: "Origin", field_type: "value_source" }];
const details = { tables: [{ name: "orders", columns, column_behaviors: {
  Price: { sourced_by: "Origin" }, "Supplier row": { hidden_from_forms: true, generated_from: "Price" },
  Origin: { generated_from: "Price", value_source_options: [
    { kind: 1, value: "Supplier prices", table: "prices", column: "Price", link_column: "Supplier row" }, { kind: 2, value: "Manual" },
  ] },
} }, { name: "prices", row_display_columns: ["Product", "Price"], columns: [{ name: "Product", field_type: "text" }, { name: "Price", field_type: "numeric" }] }] };

test("selectors precede their output and hidden companions remain in state without extra display fields", () => {
  const fields = buildRecordFieldDefinitions(columns, details, "orders");
  assert.deepEqual(fields.map((field) => field.dataKey), ["Origin", "Price", "Unrelated", "Supplier row"]);
  assert.equal(fields[0].isComputed, false);
  assert.equal(fields[1].sourcedBy, "Origin");
  assert.equal(fields[3].hiddenFromForms, true);
  assert.equal(fields[3].linkTargetTable, "prices");
  assert.deepEqual(fields[3].linkDisplayColumns, ["Product", "Price"]);
});

test("changing the selector clears the snapshot, hidden link, display, and resolved version", () => {
  const state = createEmptyFormState("profile", "orders", buildRecordFieldDefinitions(columns, details, "orders"));
  state.values = ["Supplier prices", "3.75", "keep", "42"];
  state.baselineValues = [...state.values];
  state.linkDisplayMap[3] = "Bolt · 3.75";
  state.resolvedLinks = { "Supplier row": { id: "42", status: 0, saved: { version: "7", data: {}, row_display_values: [] } } };
  setFieldValue(state, 0, "Manual", true);
  assert.deepEqual(state.values, ["Manual", "", "keep", ""]);
  assert.equal(state.linkDisplayMap[3], undefined);
  assert.equal(state.resolvedLinks["Supplier row"], undefined);
  assert.equal(state.hasUnsavedChanges, true);
});

test("loading or reselecting the same source keeps the stored snapshot", () => {
  const state = createEmptyFormState("profile", "orders", buildRecordFieldDefinitions(columns, details, "orders"));
  state.values = ["Supplier prices", "3.750", "keep", "42"];
  setFieldValue(state, 0, "Supplier prices", true);
  assert.deepEqual(state.values, ["Supplier prices", "3.750", "keep", "42"]);
  setFieldValue(state, 0, "Manual", false);
  assert.equal(state.values[1], "3.750");
});
