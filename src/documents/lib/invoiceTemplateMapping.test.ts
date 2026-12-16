import test from "node:test";
import assert from "node:assert/strict";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import type { TemplateModuleMapping } from "./invoiceTemplateMapping.ts";
import { buildInvoiceTemplateMapping, createInvoiceTemplateMapping, createSourceMappedInvoiceDraft } from "./invoiceTemplateMapping.ts";

const accountingMapping: TemplateModuleMapping = {
  modules: [{ id: "accounting", exclusive_roles: [], field_types: [],
    column_roles: ["name", "tax_point_date", "account", "debit", "credit"].map((name) => ({ name, field_type: "accounting" })) }],
  columnTypes: { accounting: { compound: true, requires_currency: true }, money: { requires_currency: true } },
};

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
  draft.bindings[0] = { ...draft.bindings[0], columnId: null, moduleRole: { module_id: "accounting", name: "credit" } };
  draft.bindings[1] = { ...draft.bindings[1], columnId: null, moduleRole: { module_id: "accounting", name: "account" } };
  draft.bindings[2] = { ...draft.bindings[2], columnId: null, moduleRole: { module_id: "accounting", name: "debit" } };

  const payload = buildInvoiceTemplateMapping(draft, "demo", "invoice", accountingMapping);
  assert.deepEqual(payload.fieldBindings.map((binding) => binding.module_role), ["credit", "account", "debit"].map((name) => ({ module_id: "accounting", name })));
  assert.ok(payload.fieldBindings.every((binding) => binding.column_name === ""));
});

test("accepts server-compatible table names and compares their identity case-insensitively", () => {
  const draft = createInvoiceTemplateMapping(["invoice.number", "Items[].description"], "Invoice");
  draft.tables[0].tableName = "INVOICE";
  draft.tables[1].tableName = "Invoice-Lines";

  const payload = buildInvoiceTemplateMapping(draft, "demo", "Invoice");
  assert.equal(payload.tables[0].definition.table_name, "INVOICE");
  assert.equal(payload.tables[1].definition.table_name, "Invoice-Lines");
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


test("automatically maps exact qualified sources and preserves dotted and spaced column names", () => {
  const draft = createSourceMappedInvoiceDraft([
    "adresar.Firma", "adresar.ICO", 'adresar."tel."', 'TOVAR[].Skladova_karta."C.Karty"', "TOVAR[].Skladova_karta.DPH %",
  ], "Zakazka", [
    { name: "adresar", columns: [{ name: "Firma", fieldType: "text" }, { name: "ICO", fieldType: "text" }, { name: "tel.", fieldType: "text" }] },
    { name: "Skladova_karta", columns: [{ name: "C.Karty", fieldType: "text" }, { name: "DPH %", fieldType: "numeric" }] },
  ]);
  const payload = buildInvoiceTemplateMapping(draft, "demo", "Zakazka");
  assert.deepEqual(payload.fieldBindings.map((binding) => binding.source_column_name), ["Firma", "ICO", "tel.", "C.Karty", "DPH %"]);
  assert.equal(draft.bindings[0].columnId, draft.bindings[1].columnId);
  assert.equal(draft.bindings[0].columnId, draft.bindings[2].columnId);
  assert.equal(draft.bindings[3].columnId, draft.bindings[4].columnId);
  assert.equal(draft.tables[0].columns.length, 1);
  assert.equal(draft.tables[1].columns.length, 2);
  assert.equal(payload.tables[0].definition.columns[0].link_mode, 1);
  assert.equal(payload.tables[1].definition.columns[0].link_mode, 0);
  assert.equal(payload.tables[1].definition.columns[1].link_mode, 1);
});

test("a nested source binds to its first link and preserves the full path", () => {
  const path = 'lines[].Orders.Buyer.Country."C.Name"';
  const draft = createSourceMappedInvoiceDraft([path], "Invoice", [
    { name: "Orders", columns: [{ name: "Buyer", fieldType: "link(Customers)" }] },
  ]);
  const [binding] = buildInvoiceTemplateMapping(draft, "demo", "Invoice").fieldBindings;
  assert.equal(binding.field_path, path);
  assert.equal(binding.source_table_name, "Orders");
  assert.equal(binding.source_column_name, "Buyer");
});

test("creates accountant-entry columns for unqualified, missing, and ambiguous sources", () => {
  const draft = createSourceMappedInvoiceDraft(["Datum", "adresar.Unknown", "adresar.ICO", "PocetMJ"], "Zakazka", [
    { name: "adresar", columns: [{ name: "ICO", fieldType: "text" }] },
    { name: "adresar", columns: [{ name: "ICO", fieldType: "text" }] },
  ]);
  assert.ok(draft.bindings.every((binding) => binding.columnId !== null && binding.sourceTableName === ""));
  const payload = buildInvoiceTemplateMapping(draft, "demo", "Zakazka");
  assert.deepEqual(payload.tables[0].definition.columns.map((column: { name: string }) => column.name), ["Datum", "adresar.Unknown", "adresar.ICO", "PocetMJ"]);
});

test("publishes a mix of linked data and accountant-entered header and item fields", () => {
  const draft = createSourceMappedInvoiceDraft(["C.Zakazky", "adresar.ICO", "TOVAR[].PocetMJ", "TOVAR[].PC 10%"], "Zakazka", [
    { name: "adresar", columns: [{ name: "ICO", fieldType: "text" }] },
  ]);
  const payload = buildInvoiceTemplateMapping(draft, "demo", "Zakazka");
  assert.deepEqual(payload.fieldBindings.map((binding) => [binding.column_name, binding.source_column_name]), [
    ["C.Zakazky", ""], ["adresar", "ICO"], ["PocetMJ", ""], ["PC 10%", ""],
  ]);
  assert.equal(payload.tables[1].definition.columns[0].field_type, "link(Zakazka)");
});


test("document mappings accept declared roles from an alternative engine", () => {
  const draft = createInvoiceTemplateMapping(["receipt.amount"], "receipt");
  draft.tables[0].columns[0] = { ...draft.tables[0].columns[0], name: "cash_entry", fieldType: "cash_entry", currency: "EUR" };
  draft.bindings[0] = { ...draft.bindings[0], columnId: null, moduleRole: { module_id: "alternative_books", name: "amount" } };
  const metadata: TemplateModuleMapping = {
    modules: [{ id: "alternative_books", exclusive_roles: [], field_types: [], column_roles: [{ name: "amount", field_type: "cash_entry" }] }],
    columnTypes: { cash_entry: { compound: true, requires_currency: true } },
  };
  const payload = buildInvoiceTemplateMapping(draft, "demo", "receipt", metadata);
  assert.deepEqual(payload.fieldBindings[0].module_role, { module_id: "alternative_books", name: "amount" });
  assert.throws(() => buildInvoiceTemplateMapping(draft, "demo", "receipt", { ...metadata, modules: [] }));
  draft.bindings[0].moduleRole!.module_id = "accounting";
  assert.throws(() => buildInvoiceTemplateMapping(draft, "demo", "receipt", metadata));
});

test("an explicit lookup applies only to its source link and preserves copied defaults on lines", () => {
  const draft = createSourceMappedInvoiceDraft(["buyer.name", "buyer.address", "items[].buyer.name"], "invoice", [
    { name: "buyer", columns: [{ name: "name", fieldType: "text" }, { name: "address", fieldType: "text" }] },
  ]);
  const [root, line] = draft.tables;
  assert.equal(draft.bindings[0].columnId, draft.bindings[1].columnId);
  draft.linkModes = { [root.columns[0].id]: LinkMode.Lookup };
  const payload = buildInvoiceTemplateMapping(draft, "demo", "invoice");
  assert.equal(payload.tables[0].definition.columns[0].link_mode, LinkMode.Lookup);
  assert.equal(payload.tables[1].definition.columns[0].link_mode, LinkMode.Lookup);
  assert.equal(payload.tables[1].definition.columns[1].link_mode, LinkMode.Copied);
  assert.notEqual(root.columns[0].id, line.columns[1].id);
});
