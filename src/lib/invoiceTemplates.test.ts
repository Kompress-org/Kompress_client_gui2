import assert from "node:assert/strict";
import test from "node:test";
import { invoiceTemplatesFromResponse } from "./invoiceTemplates.ts";

test("normalizes template catalogues across protobuf JSON naming", () => {
  assert.deepEqual(invoiceTemplatesFromResponse({ templates: [
    { id: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", typstCompilerVersion: "0.13" },
    { id: "42", template_name: "invoice", input_table_name: "invoices", version: 3, source_code: "three", source_sha256: "abc", created_at: "now" },
    { template_name: "", input_table_name: "broken" },
  ] }), [
    { templateVersionId: "42", templateName: "invoice", inputTableName: "invoices", version: 3, sourceCode: "three", compilerVersion: "", sourceSha256: "abc", createdAt: "now" },
    { templateVersionId: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", compilerVersion: "0.13", sourceSha256: "", createdAt: "" },
  ]);
});
