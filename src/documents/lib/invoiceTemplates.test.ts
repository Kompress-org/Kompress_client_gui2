import assert from "node:assert/strict";
import test from "node:test";
import { closingPostings, invoiceTemplatesFromResponse, publishedTextTables, textTemplateNotice, unboundFields } from "./invoiceTemplates.ts";
import { textTemplateAttachment } from "./invoiceHydration.ts";

test("normalizes template catalogues across protobuf JSON naming", () => {
  assert.deepEqual(invoiceTemplatesFromResponse({ templates: [
    { id: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", rendererVersion: "0.13" },
    { id: "42", format: "text", template_name: "invoice", input_table_name: "invoices", version: 3, source_code: "three", source_sha256: "abc", created_at: "now", field_bindings: [
      { field_path: "customer.name", collection_path: "", column_name: "customer", source_table_name: "customers", source_column_name: "name" },
    ] },
    { template_name: "", input_table_name: "broken" },
  ] }), [
    { format: "text", templateVersionId: "42", templateName: "invoice", inputTableName: "invoices", version: 3, sourceCode: "three", compilerVersion: "", sourceSha256: "abc", createdAt: "now", pdfLayout: null, fieldPaths: [], boundFields: ["customer.name"] },
    { format: "typst", templateVersionId: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", compilerVersion: "0.13", sourceSha256: "", createdAt: "", pdfLayout: null, fieldPaths: [], boundFields: [] },
  ]);
});

test("a detached or second year invoice reuses the published version and the current profile links", () => {
  const [template] = invoiceTemplatesFromResponse({ templates: [{
    id: "42", format: "text", template_name: "invoice", input_table_name: "Orders",
    field_paths: ["Orders.Number", "lines[].Goods.Name"],
  }] });
  const tables = ["first", "second"].flatMap(profileName => [
    { profileName, name: "Orders", columns: [{ name: "Number", fieldType: "text" }] },
    { profileName, name: "Goods", columns: [
      { name: "Name", fieldType: "text" }, { name: profileName, fieldType: "link", linkTarget: "Orders" },
    ] },
  ]);
  for (const profile of ["first", "second"]) {
    const published = publishedTextTables(template, profile, tables);
    assert.ok(published);
    assert.equal(published.match.kind, "existing");
    assert.equal(published.target.templateVersionId, "42");
    assert.equal(published.target.candidate, false);
    assert.equal(textTemplateNotice(published.target), "text-template-attached");
    assert.deepEqual(textTemplateAttachment(published.match, {}), {
      root_table: "Orders", lists: [{ collection_path: "lines[]", table_name: "Goods", parent_link: profile }],
    });
  }
  assert.equal(publishedTextTables({ ...template, inputTableName: "Other" }, "first", tables), null);
  // The input table is here, but the list table is not. Creating Orders again would fail.
  assert.deepEqual(publishedTextTables(template, "first", [tables[0]])?.match, { kind: "unknown", path: "lines[].Goods.Name" });
  assert.equal(publishedTextTables(template, "third", tables), null);
  assert.equal(publishedTextTables({ ...template, format: "typst" }, "first", tables), null);
});

test("replacing attached text reports an update and reads both the saved tables and closing rule", () => {
  const existing_tables = { root_table: "Orders", lists: [] };
  const issue_closure = { state_column: "State", posting_table: "Decision", link_column: "Order",
    posting_column: "Value", when_state: "f", final_state: "fs" };
  const [active] = invoiceTemplatesFromResponse({ templates: [
    { id: "43", format: "text", template_name: "invoice", input_table_name: "Orders", existing_tables, issue_closure },
  ] });
  assert.deepEqual(active.existingTables, existing_tables);
  assert.deepEqual(active.issueClosure, issue_closure);
  assert.equal(textTemplateNotice({ candidate: true }, active), "invoice-template-updated");
  assert.equal(textTemplateNotice({ candidate: true }), "text-template-attached");
});

test("a template that lost a column is still listed and names it", () => {
  const item = { id: "43", format: "text", template_name: "invoice", input_table_name: "Orders" };
  const [lost, whole] = invoiceTemplatesFromResponse({ templates: [
    { ...item, lost_fields: ["Orders.Number", "items[]"] }, { ...item, template_name: "receipt", lost_fields: [] },
  ] });
  assert.deepEqual(lost.lostFields, ["Orders.Number", "items[]"]);
  assert.equal(whole.lostFields, undefined);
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

test("the issue setting offers only a unique dated posting to the attached root", () => {
  const state = { name: "State", enum_options: ["k", "f", "fs"], final_options: ["fs"] };
  const writer = { name: "Decision", columns: [
    { name: "Order", link_target: "Orders", unique: true },
    { name: "Value", ledger_postings: [{ target_column: "State", link_column: "Order", date_column: "Day" }] },
  ] };
  const tables = [{ name: "Orders", columns: [state] }, writer];
  const [posting] = closingPostings(tables, "Orders");
  assert.deepEqual(posting, { state_column: "State", posting_table: "Decision", link_column: "Order",
    posting_column: "Value", states: ["k", "f"], finals: ["fs"] });
  const issue_closure = { state_column: "State", posting_table: "Decision", link_column: "Order",
    posting_column: "Value", when_state: "f", final_state: "fs" };
  assert.deepEqual(invoiceTemplatesFromResponse({ templates: [
    { template_name: "Invoice", input_table_name: "Orders", issue_closure },
  ] })[0].issueClosure, issue_closure);
  writer.columns[0].unique = false;
  assert.deepEqual(closingPostings(tables, "Orders"), []);
});
