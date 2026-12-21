import assert from "node:assert/strict";
import test from "node:test";
import { invoiceTemplatesFromResponse, unboundFields } from "./invoiceTemplates.ts";

test("normalizes template catalogues across protobuf JSON naming", () => {
  assert.deepEqual(invoiceTemplatesFromResponse({ templates: [
    { id: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", rendererVersion: "0.13" },
    { id: "42", format: "text", template_name: "invoice", input_table_name: "invoices", version: 3, source_code: "three", source_sha256: "abc", created_at: "now", field_bindings: [
      { field_path: "customer.name", collection_path: "", column_name: "customer", source_table_name: "customers", source_column_name: "name" },
    ] },
    { template_name: "", input_table_name: "broken" },
  ] }), [
    { format: "text", templateVersionId: "42", templateName: "invoice", inputTableName: "invoices", version: 3, sourceCode: "three", compilerVersion: "", sourceSha256: "abc", createdAt: "now", pdfLayout: null, boundFields: ["customer.name"] },
    { format: "typst", templateVersionId: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", compilerVersion: "0.13", sourceSha256: "", createdAt: "", pdfLayout: null, boundFields: [] },
  ]);
});

test("a design may hide bound fields and show them again, but not add unbound ones", () => {
  const [template] = invoiceTemplatesFromResponse({ templates: [
    { id: "1", template_name: "invoice", input_table_name: "invoices", source_code: "{{number}}",
      field_bindings: ["number", "buyer.name", "lines[].item"].map((field_path) => ({ field_path })) },
  ] });
  assert.deepEqual(unboundFields(["number"], template), []);
  assert.deepEqual(unboundFields(["lines[].item", "buyer.name", "number"], template), []);
  assert.deepEqual(unboundFields(["number", "buyer.phone", "total"], template), ["buyer.phone", "total"]);
});
