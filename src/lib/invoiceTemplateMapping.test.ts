import test from "node:test";
import assert from "node:assert/strict";
import { buildInvoiceTemplateMapping, createInvoiceTemplateMapping } from "./invoiceTemplateMapping.ts";

test("creates nested table scopes and stable explicit field bindings", () => {
  const draft = createInvoiceTemplateMapping([
    "invoice.number",
    "items[].description",
    "items[].allocations[].quantity",
  ], "invoice");

  assert.deepEqual(draft.tables.map((table) => table.scope), ["", "items[]", "items[].allocations[]"]);
  draft.tables[1].tableName = "invoice_lines";
  const payload = buildInvoiceTemplateMapping(draft, "demo", "invoice");
  assert.deepEqual(payload.fieldBindings.map((binding) => binding.column_name), ["number", "description", "quantity"]);
  assert.equal(payload.tables[1].definition.columns[0].field_type, "link(invoice)");
  assert.equal(payload.tables[2].definition.columns[0].field_type, "link(invoice_lines)");
});

test("maps shuffled invoice paths to semantic accounting roles", () => {
  const draft = createInvoiceTemplateMapping(["invoice.credit", "invoice.account", "invoice.debit"], "invoice");
  draft.tables[0].columns.push({ id: "accounting", name: "accounting", fieldType: "accounting", currency: "EUR", required: false, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false });
  draft.bindings[0] = { ...draft.bindings[0], columnId: null, accountingRole: 5 };
  draft.bindings[1] = { ...draft.bindings[1], columnId: null, accountingRole: 3 };
  draft.bindings[2] = { ...draft.bindings[2], columnId: null, accountingRole: 4 };

  const payload = buildInvoiceTemplateMapping(draft, "demo", "invoice");
  assert.deepEqual(payload.fieldBindings.map((binding) => binding.accounting_role), [5, 3, 4]);
  assert.ok(payload.fieldBindings.every((binding) => binding.column_name === ""));
});

test("accepts server-compatible table names and compares their identity case-insensitively", () => {
  const draft = createInvoiceTemplateMapping(["invoice.number", "Items[].description"], "Invoice");
  draft.tables[0].tableName = "INVOICE";
  draft.tables[1].tableName = "Invoice Lines (€)!";

  const payload = buildInvoiceTemplateMapping(draft, "demo", "Invoice");
  assert.equal(payload.tables[0].definition.table_name, "INVOICE");
  assert.equal(payload.tables[1].definition.table_name, "Invoice Lines (€)!");
  assert.equal(payload.tables[1].definition.columns[0].field_type, "link(INVOICE)");

  draft.tables[1].tableName = "invoice";
  assert.throws(() => buildInvoiceTemplateMapping(draft, "demo", "Invoice"), /used more than once/);
});

test("preserves broad column display names in table definitions and references", () => {
  const draft = createInvoiceTemplateMapping(["invoice.number"], "Invoice");
  draft.tables[0].columns[0].name = "Číslo faktúry (€)";
  draft.tables[0].columns[0].indexed = true;
  draft.tables[0].rowDisplayColumns = "Číslo faktúry (€)";

  const payload = buildInvoiceTemplateMapping(draft, "demo", "Invoice");
  assert.equal(payload.tables[0].definition.columns[0].name, "Číslo faktúry (€)");
  assert.deepEqual(payload.tables[0].definition.indexes, ["Číslo faktúry (€)"]);
  assert.deepEqual(payload.tables[0].definition.row_display_columns, ["Číslo faktúry (€)"]);
  assert.equal(payload.fieldBindings[0].column_name, "Číslo faktúry (€)");
});
