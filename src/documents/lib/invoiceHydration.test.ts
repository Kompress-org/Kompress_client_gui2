import assert from "node:assert/strict";
import test from "node:test";
import { hasInvoiceRenderFunction, invoiceCollectionParentColumn, invoiceCollectionScopes, invoiceContractPaths, linkedParentPath, projectInvoiceTemplateData, rowFromSearchHit } from "./invoiceHydration.ts";

test("recognizes the PDF render contract", () => {
  assert.equal(hasInvoiceRenderFunction("#let kompress_render(data) = [Invoice]"), true);
  assert.equal(hasInvoiceRenderFunction("#let invoice = (number: 1)"), false);
});

test("reads the restricted invoice contract including comments and escaped strings", () => {
  const source = `#let kompress_fields = (\n  "number", // root\n  "items[].label",\n  /* nested */ "items[].taxes[].name",\n)`;
  assert.deepEqual(invoiceContractPaths(source), ["number", "items[].label", "items[].taxes[].name"]);
});

test("derives generated child tables and immediate parents", () => {
  assert.deepEqual(invoiceCollectionScopes('#let kompress_fields = ("items[].name", "items[].taxes[].rate")', "invoice"), [
    { collectionPath: "items[]", collectionKey: "items", tableName: "invoice_items", parentTableName: "invoice", parentCollectionPath: null, depth: 1 },
    { collectionPath: "items[].taxes[]", collectionKey: "taxes", tableName: "invoice_items_taxes", parentTableName: "invoice_items", parentCollectionPath: "items[]", depth: 2 },
  ]);
});

test("finds the real parent-link column used to hydrate an invoice collection", () => {
  assert.equal(invoiceCollectionParentColumn({ columns: [
    { name: "invoice_id", field_type: "link(invoice)", required: true },
    { name: "description", field_type: "text" },
  ] }, "invoice"), "invoice_id");
  assert.equal(invoiceCollectionParentColumn({ columns: [
    { name: "parent_document", fieldType: "link(invoice)", required: true },
  ] }, "invoice"), "parent_document");
  assert.equal(invoiceCollectionParentColumn({ columns: [
    { name: "customer_id", field_type: "link(customer)", required: true },
  ] }, "invoice"), "");
});

test("projects local and linked source columns into the template field paths", () => {
  const data = {
    surname: "Novak",
    customer: { legal_name: "Example", country: "Slovakia" },
    items: [{ good: { label: "Laptop", unit_price: "900" } }],
  };
  assert.deepEqual(projectInvoiceTemplateData(data, [
    { fieldPath: "customer.name", collectionPath: "", columnName: "customer", sourceTableName: "customers", sourceColumnName: "legal_name" },
    { fieldPath: "customer.state", collectionPath: "", columnName: "customer", sourceTableName: "customers", sourceColumnName: "country" },
    { fieldPath: "surname", collectionPath: "", columnName: "surname", sourceTableName: "", sourceColumnName: "" },
    { fieldPath: "items[].good.good_name", collectionPath: "items[]", columnName: "good", sourceTableName: "goods", sourceColumnName: "label" },
    { fieldPath: "items[].good.price", collectionPath: "items[]", columnName: "good", sourceTableName: "goods", sourceColumnName: "unit_price" },
  ]), {
    customer: { name: "Example", state: "Slovakia" },
    surname: "Novak",
    items: [{ good: { good_name: "Laptop", price: "900" } }],
  });
  assert.deepEqual(projectInvoiceTemplateData({
    adresar: { "tel.": "+421 900" },
  }, [
    { fieldPath: "adresar.tel.", collectionPath: "", columnName: "adresar", sourceTableName: "adresar", sourceColumnName: "tel." },
  ]), {
    adresar: { "tel.": "+421 900" },
  });
});

test("normalizes Search2 rows and preserves string IDs", () => {
  assert.deepEqual(rowFromSearchHit({ id: "9223372036854775807", content_json: '{"name":"Line"}' }), { id: "9223372036854775807", name: "Line" });
  assert.equal(rowFromSearchHit({ content_json: "bad" }), null);
});

test("extracts linked parent schema path for plain, dotted, and spaced columns", () => {
  assert.equal(linkedParentPath({ path: "adresar.tel.", link: { column: "tel." } }), "adresar");
  assert.equal(linkedParentPath({ path: "Zakazka.C.Faktury", link: { column: "C.Faktury" } }), "Zakazka");
  assert.equal(linkedParentPath({ path: "polozky[].Tovar.DPH %", link: { column: "DPH %" } }), "polozky[].Tovar");
  assert.equal(linkedParentPath({ path: "cislo", link: null }), null);
});
