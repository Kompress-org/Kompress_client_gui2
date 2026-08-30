import assert from "node:assert/strict";
import test from "node:test";
import { hasInvoiceRenderFunction, invoiceCollectionScopes, invoiceContractPaths, rowFromSearchHit } from "./invoiceHydration.ts";

test("recognizes the PDF render contract", () => {
  assert.equal(hasInvoiceRenderFunction("#let komp_ac_render(data) = [Invoice]"), true);
  assert.equal(hasInvoiceRenderFunction("#let invoice = (number: 1)"), false);
});

test("reads the restricted invoice contract including comments and escaped strings", () => {
  const source = `#let komp_ac_fields = (\n  "number", // root\n  "items[].label",\n  /* nested */ "items[].taxes[].name",\n)`;
  assert.deepEqual(invoiceContractPaths(source), ["number", "items[].label", "items[].taxes[].name"]);
});

test("derives generated child tables and immediate parents", () => {
  assert.deepEqual(invoiceCollectionScopes('#let komp_ac_fields = ("items[].name", "items[].taxes[].rate")', "invoice"), [
    { collectionPath: "items[]", collectionKey: "items", tableName: "invoice_items", parentTableName: "invoice", parentCollectionPath: null, depth: 1 },
    { collectionPath: "items[].taxes[]", collectionKey: "taxes", tableName: "invoice_items_taxes", parentTableName: "invoice_items", parentCollectionPath: "items[]", depth: 2 },
  ]);
});

test("normalizes Search2 rows and preserves string IDs", () => {
  assert.deepEqual(rowFromSearchHit({ id: "9223372036854775807", content_json: '{"name":"Line"}' }), { id: "9223372036854775807", name: "Line" });
  assert.equal(rowFromSearchHit({ content_json: "bad" }), null);
});
