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
