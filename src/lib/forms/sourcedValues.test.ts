import assert from "node:assert/strict";
import test from "node:test";
import { applySourcedValuePayload, clearSourcedDependents, parseValueSourceOptions, orderSourcedValueFields, selectedValueSource, sourcedValueUsesOrdinaryInput, ValueSourceKind } from "./sourcedValues.ts";
import type { FieldDefinition } from "./state.ts";

const options = parseValueSourceOptions([
  { kind: 1, value: "Supplier prices", table: "prices", column: "Price", link_column: "Supplier row" },
  { kind: 1, value: "Other prices", table: "other_prices", column: "Cost", link_column: "Other row" },
  { kind: 2, value: "Type a price" },
], [{ name: "prices", row_display_columns: ["Product", "Price"] }]);
const field = (dataKey: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  dataKey, displayName: dataKey, originalDisplayName: dataKey, dataType: "numeric", isLink: false, isComputed: false, ...extra,
});
const fields = [field("Origin", { valueSource: { options } }), field("Price", { sourcedBy: "Origin" }),
  field("Supplier row", { isLink: true, hiddenFromForms: true }), field("Other row", { isLink: true, hiddenFromForms: true })];

function payload(values: Record<string, string>) {
  const data: Record<string, unknown> = { ...values };
  applySourcedValuePayload(fields, (key) => values[key] ?? "", data);
  return data;
}

test("source identities use typed kinds and public aliases, never their labels", () => {
  assert.equal(options[0].kind, ValueSourceKind.Table);
  if (options[0].kind === ValueSourceKind.Table) assert.deepEqual(options[0].displayColumns, ["Product", "Price"]);
  const read = (key: string) => key === "Origin" ? "Type a price" : "";
  assert.equal(selectedValueSource(fields, fields[1], read)?.kind, ValueSourceKind.Manual);
  assert.equal(sourcedValueUsesOrdinaryInput(fields, fields[1], read), true);
  assert.equal(sourcedValueUsesOrdinaryInput(fields, fields[1], () => ""), false);
  assert.throws(() => parseValueSourceOptions([{ kind: "1", value: "manual" }]));
  assert.throws(() => parseValueSourceOptions([{ kind: 0, value: "bad" }]));
  assert.throws(() => parseValueSourceOptions([{ kind: 1, value: "bad", table: "prices", column: "Price" }]));
  assert.throws(() => parseValueSourceOptions([{ kind: 2, value: "a" }, { kind: 2, value: "b" }]));
});

test("table writes omit the copied snapshot and inactive links without changing the imported data", () => {
  const imported = { Origin: "Supplier prices", Price: "3.750", "Supplier row": "9007199254740993", "Other row": "99" };
  assert.deepEqual(payload(imported), { Origin: "Supplier prices", "Supplier row": "9007199254740993" });
  assert.equal(imported.Price, "3.750");
  assert.equal(imported["Other row"], "99");
});

test("manual writes keep the ordinary value and omit all table companions", () => {
  assert.deepEqual(payload({ Origin: "Type a price", Price: "3.750", "Supplier row": "42", "Other row": "99" }), {
    Origin: "Type a price", Price: "3.750",
  });
});

test("an empty selector explicitly clears the output and every companion on PUT", () => {
  assert.deepEqual(payload({ Origin: "", Price: "old", "Supplier row": "42", "Other row": "99" }), {
    Origin: "", Price: "", "Supplier row": "", "Other row": "",
  });
});

test("source switches clear the output and all links regardless of which option was active", () => {
  const cleared: string[] = [];
  clearSourcedDependents(fields, fields[0], (key) => cleared.push(key));
  assert.deepEqual(cleared, ["Price", "Supplier row", "Other row"]);
});

test("saved source selections retain their link version when the id still matches", () => {
  const values: Record<string, string> = { Origin: "Supplier prices", Price: "3.75", "Supplier row": "42" };
  const data: Record<string, unknown> = { ...values };
  applySourcedValuePayload(fields, (key) => values[key] ?? "", data, { "Supplier row": { id: "42", saved: { version: "7" } } });
  assert.deepEqual(data, { Origin: "Supplier prices", "Supplier row": { id: "42", version: "7" } });
  applySourcedValuePayload(fields, (key) => key === "Supplier row" ? "43" : values[key] ?? "", data, { "Supplier row": { id: "42", saved: { version: "7" } } });
  assert.equal(data["Supplier row"], "43");
});


test("server money layout cannot separate a selector from its output or expose hidden companions", () => {
  const laidOut = [fields[1], fields[2], field("Currency"), fields[0], fields[3]];
  assert.deepEqual(orderSourcedValueFields(laidOut).map((field) => field.dataKey), ["Origin", "Price", "Currency", "Supplier row", "Other row"]);
  assert.deepEqual(laidOut.map((field) => field.dataKey), ["Price", "Supplier row", "Currency", "Origin", "Other row"]);
});


test("company sources share selector ordering and clearing while retaining module-owned link payloads", () => {
  const options = parseValueSourceOptions([
    { kind: ValueSourceKind.Company, value: "Local register", directory: 1 },
    { kind: ValueSourceKind.Company, value: "Own companies", directory: 3 },
  ]);
  const companyFields = [field("Buyer", { sourcedBy: "Origin", isLink: true }), field("Origin", { valueSource: { options } })];
  assert.deepEqual(orderSourcedValueFields(companyFields).map((field) => field.dataKey), ["Origin", "Buyer"]);
  const read = (key: string) => key === "Origin" ? "Local register" : "42";
  assert.deepEqual(selectedValueSource(companyFields, companyFields[0], read), options[0]);
  assert.equal(sourcedValueUsesOrdinaryInput(companyFields, companyFields[0], read), true);
  assert.equal(sourcedValueUsesOrdinaryInput(companyFields, companyFields[0], () => ""), true);
  const data = { Origin: "Local register", Buyer: { id: "42", version: "7" } };
  applySourcedValuePayload(companyFields, read, data);
  assert.deepEqual(data, { Origin: "Local register", Buyer: { id: "42", version: "7" } });
  const cleared: string[] = [];
  clearSourcedDependents(companyFields, companyFields[1], (key) => cleared.push(key));
  assert.deepEqual(cleared, ["Buyer"]);
  assert.throws(() => parseValueSourceOptions([{ kind: ValueSourceKind.Company, value: "Invalid", directory: 99 }]));
  assert.throws(() => parseValueSourceOptions([{ kind: ValueSourceKind.Company, value: "Invalid", directory: "1" }]));
  assert.throws(() => parseValueSourceOptions([
    { kind: ValueSourceKind.Company, value: "First", directory: 1 },
    { kind: ValueSourceKind.Company, value: "Second", directory: 1 },
  ]));
});
