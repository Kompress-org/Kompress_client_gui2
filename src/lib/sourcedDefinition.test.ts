import assert from "node:assert/strict";
import test from "node:test";
import { canSourceColumn, matchingSourceColumns, sourcedGeneratedColumns } from "./sourcedDefinition.ts";

test("table source columns must match the full type and fixed money currency", () => {
  const table = { name: "prices", columns: [
    { name: "EUR", fieldType: "money", currency: "EUR" }, { name: "USD", fieldType: "money", currency: "USD" },
    { name: "Number", fieldType: "numeric", currency: "" }, { name: "Link", fieldType: "link(products)", currency: "" },
  ] };
  assert.deepEqual(matchingSourceColumns(table, "MONEY", "EUR").map((column) => column.name), ["EUR"]);
  assert.deepEqual(matchingSourceColumns(table, "link(products)", "").map((column) => column.name), ["Link"]);
  assert.deepEqual(matchingSourceColumns(table, "link(customers)", ""), []);
});

test("source declarations generate their dynamic selector and table links", () => {
  assert.deepEqual(sourcedGeneratedColumns("Price", { sources: [
    { source: { Table: { table: "prices", column: "Cost" } } }, { source: { Manual: {} } },
  ] }), [{ name: "Price source", field_type: "value_source" }, { name: "Price from prices", field_type: "link(prices)" }]);
  assert.deepEqual(sourcedGeneratedColumns("Price"), []);
});

test("compound, companion-generating and incompatible behaviors cannot receive sources", () => {
  for (const field_type of ["phone", "iban", "account", "accounting", "value_source", "link(company_directory)"]) assert.equal(canSourceColumn({ field_type }), false);
  assert.equal(canSourceColumn({ field_type: "numeric", quantity_ledger: true }), false);
  assert.equal(canSourceColumn({ field_type: "boolean", boolean_ledger: 1 }), false);
  assert.equal(canSourceColumn({ field_type: "money", row_currency: {} }), false);
  assert.equal(canSourceColumn({ field_type: "money", conversion: {} }), false);
  assert.equal(canSourceColumn({ field_type: "link(products)" }), true);
  assert.equal(canSourceColumn({ field_type: "instant(3)" }), true);
});

test("source catalogs retain precise temporal types and exclude per-row money", async () => {
  const { sourcedSourceTablesFromDetails } = await import("./sourcedDefinition.ts");
  const details = { tables: [{ name: "events", columns: [
    { name: "At", field_type: "instant(3)" }, { name: "Phone", field_type: "phone" },
    { name: "Variable", field_type: "money", row_currency: { column: "Currency" } },
    { name: "Fixed", field_type: "money", currency: "EUR" },
  ] }] };
  assert.deepEqual(sourcedSourceTablesFromDetails(details, ["events"]), [{ name: "events", columns: [
    { name: "At", fieldType: "instant(3)", currency: "" }, { name: "Fixed", fieldType: "money", currency: "EUR" },
  ] }]);
});
