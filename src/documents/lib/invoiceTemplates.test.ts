import assert from "node:assert/strict";
import test from "node:test";
import { closingPostings, invoiceTemplatesFromResponse, libraryTemplates, profileTemplateSources, publishedTextTables, sameTemplateHeads, templateHandoff, templateHeads, textTemplateNotice, unboundFields } from "./invoiceTemplates.ts";
import { matchTextTemplateTables, textTemplateAttachment } from "./invoiceHydration.ts";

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

test("library search edits the active layout while preserving the separately published version and inactive templates", () => {
  const catalogue = invoiceTemplatesFromResponse({ templates: [
    { id: "11", format: "text", template_name: "Invoice", input_table_name: "Sales" },
    { id: "12", format: "text", template_name: "Receipt", input_table_name: "Orders" },
  ] });
  const enabled = [{ ...catalogue[0], templateVersionId: "9", sourceCode: "active" }];
  assert.equal(libraryTemplates(catalogue, enabled, "all", "", "Year").length, 2);
  const [row] = libraryTemplates(catalogue, enabled, "active", "sale", "Year");
  assert.equal(row.current.sourceCode, "active");
  assert.equal(row.published.templateVersionId, "11");
  assert.equal(libraryTemplates(catalogue, enabled, "inactive", "RECEIPT", "Year")[0].current.templateName, "Receipt");
  assert.deepEqual(libraryTemplates(catalogue, enabled, "drafts", "", "Year"), []);
  const heads = templateHeads("  invoice ", catalogue, enabled);
  assert.deepEqual(heads, { active: "9", published: "11" });
  assert.ok(!sameTemplateHeads(heads, templateHeads("Invoice", catalogue, [])));
  assert.ok(!sameTemplateHeads(heads, templateHeads("Invoice", [], enabled)));
});

test("profile templates require ownership, a matching grant and server approval", () => {
  const access = { admin: false, create: true, editOwn: true, deleteOwn: true };
  for (const format of ["text", "typst"]) {
    const base = { format, template_name: "Invoice", input_table_name: "Sales", existing_tables: { root_table: "Sales", lists: [] } };
    const enabled = invoiceTemplatesFromResponse({ templates: [
      { ...base, id: "9007199254740993", profile_local: true, owned_by_me: true, can_edit: true, can_delete: true },
      { ...base, id: "9", template_name: "Shared", profile_local: false },
    ] });
    const [mine, shared] = enabled;
    assert.equal(mine.templateVersionId, "9007199254740993");
    const [row] = libraryTemplates([], enabled, "active", "", "Year", access);
    assert.ok(row.canEdit && row.canDelete);
    assert.deepEqual(libraryTemplates([], enabled, "all", "", "Year").map(item => item.current), [shared]);
    const other = { ...mine, ownedByMe: false };
    const [locked] = libraryTemplates([], [other], "all", "", "Year", access);
    assert.ok(!locked.canEdit && !locked.canDelete);
    const [admin] = libraryTemplates([], [other], "all", "", "Year", { ...access, admin: true });
    assert.ok(admin.canEdit && admin.canDelete);
    const [inUse] = libraryTemplates([], [{ ...mine, canDelete: false }], "all", "", "Year", access);
    assert.ok(inUse.canEdit && !inUse.canDelete);
    const [remove] = libraryTemplates([], [mine], "all", "", "Year", { ...access, editOwn: false, create: false });
    assert.ok(!remove.canEdit && remove.canDelete);
    const [createOnly] = libraryTemplates([], [mine], "all", "", "Year", { ...access, editOwn: false, deleteOwn: false });
    assert.ok(!createOnly.canEdit && !createOnly.canDelete);
  }
});

test("profile templates use readable local tables and follow readable links only", () => {
  const permissions = [
    { object: "data:books/Orders", action: "read" }, { object: "data:books/Tax", action: "export" },
    { object: "data:global/*", action: "read" }, { object: "data:global/Private", action: "deny_read" },
  ];
  const sources = profileTemplateSources("books", permissions, [
    { name: "Orders", columns: [{ name: "Buyer", linkTarget: "Contacts" }] },
    { name: "Lines", columns: [{ name: "Order", linkTarget: "Orders" }, { name: "Price" }] },
    { name: "Tax", columns: [] },
    { profileName: "global", name: "Contacts", columns: [{ name: "Name" }] },
    { profileName: "global", name: "Private", columns: [] },
  ].map(item => ({ profileName: "books", ...item })), [{ name: "Lines", group: { TemplateRootTable: "Orders" } }]);
  assert.deepEqual(sources.map(t => t.name), ["Orders", "Lines", "Contacts"]);
  assert.equal(matchTextTemplateTables(["Contacts.Name"], "books", sources).kind, "unknown");
  const match = matchTextTemplateTables(["Orders.Buyer.Name", "items[].Lines.Price"], "books", sources);
  assert.equal(match.kind, "existing");
  if (match.kind === "existing") assert.deepEqual(textTemplateAttachment(match, {}), {
    root_table: "Orders", lists: [{ collection_path: "items[]", table_name: "Lines", parent_link: "Order" }],
  });
});

test("only unused library templates with an exact revision allow deletion", () => {
  for (const format of ["text", "typst"]) {
    const item = { id: "9007199254740993", format, template_name: "Invoice", input_table_name: "Sales", deletion_tables: [] };
    const row = (fields: object) => libraryTemplates(
      invoiceTemplatesFromResponse({ templates: [{ ...item, ...fields }] }), [], "inactive", "", "Year",
    )[0];
    const removable = row({ can_delete: true });
    assert.equal(removable.canDelete, true);
    assert.equal(removable.published.templateVersionId, item.id);
    for (const fields of [{}, { can_delete: false }, { can_delete: "true" },
      { can_delete: true, id: "0" }, { can_delete: true, id: Number(item.id) }]) {
      assert.equal(row(fields).canDelete, false);
    }
  }
});

test("an active profile revision blocks deletion even if the library still reports the template unused", () => {
  const [published] = invoiceTemplatesFromResponse({ templates: [
    { id: "42", format: "text", template_name: "Invoice", input_table_name: "Sales", can_delete: true, deletion_tables: [] },
  ] });
  const active = { ...published, templateVersionId: "41" };
  assert.equal(libraryTemplates([published], [active], "all", "", "Year")[0].canDelete, false);
  assert.equal(libraryTemplates([], [active], "all", "", "Year")[0].canDelete, false);
});

const generatedRoot = {
  table_definition_id: "9007199254740993", schema_id: "9007199254740995", profile_name: "Year", table_name: "Sales",
  table_revision: "9007199254740997", applied_template_version_id: "41", removed_navigations: [],
};
const generatedList = { ...generatedRoot, table_name: "Lines", table_definition_id: "9007199254740999" };

test("profile template removal never inherits the shared template's generated tables", () => {
  const access = { admin: true, create: true, editOwn: true, deleteOwn: true };
  const template = { template_name: "Invoice", input_table_name: "Sales", can_delete: true };
  const shared = invoiceTemplatesFromResponse({ templates: [{ ...template, id: "42", deletion_tables: [generatedRoot] }] });
  const local = invoiceTemplatesFromResponse({ templates: [{
    ...template, id: "99", profile_local: true, existing_tables: { root_table: "Sales", lists: [] }, deletion_tables: [],
  }] });
  const [row] = libraryTemplates(shared, local, "all", "", "Other", access);
  assert.equal(row.canDelete, true);
  assert.equal(row.published.templateVersionId, "99");
  assert.equal(row.published.deletionTables, undefined);
  const [global] = libraryTemplates(shared, local, "all", "", "Other");
  assert.equal(global.published.templateVersionId, "42");
  assert.deepEqual(global.published.deletionTables, [generatedRoot]);
});

test("deletion reviews every generated table across profiles and applied versions", () => {
  for (const format of ["text", "typst"]) {
    const tables = [generatedRoot, generatedList, { ...generatedRoot, schema_id: "4", profile_name: "Other",
      table_definition_id: "92", applied_template_version_id: "40" }];
    const item = { id: "42", format, template_name: "Invoice", input_table_name: "Sales", can_delete: true, deletion_tables: tables };
    const library = invoiceTemplatesFromResponse({ templates: [item] });
    const enabled = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "41", can_delete: false, deletion_tables: [] }] });
    const [row] = libraryTemplates(library, enabled, "active", "", "Year");
    assert.equal(row.canDelete, true);
    assert.equal(row.published.templateVersionId, "42");
    assert.deepEqual(row.published.deletionTables, tables);
    assert.equal(libraryTemplates(library, [], "all", "", "Year")[0].canDelete, true);
    assert.equal(libraryTemplates(library, enabled, "all", "", "Other")[0].canDelete, false);
    const attached = [{ ...enabled[0], existingTables: { root_table: "Sales", lists: [] } }];
    assert.equal(libraryTemplates(library, attached, "all", "", "Year")[0].canDelete, false);
    assert.equal(libraryTemplates([{ ...library[0], canDelete: false }], enabled, "all", "", "Year")[0].canDelete, false);
  }
});

test("invalid or partial generated table scopes disable the whole deletion", () => {
  for (const deletion_tables of [undefined, {}, [generatedList], [generatedRoot, generatedRoot],
    [generatedRoot, { ...generatedList, table_revision: "0" }], [generatedRoot, { ...generatedList, schema_id: 1 }],
    [generatedRoot, { ...generatedList, table_definition_id: Number(generatedList.table_definition_id) }],
    [generatedRoot, { ...generatedList, applied_template_version_id: "44" }], [generatedRoot, { ...generatedList, table_name: "" }]]) {
    const library = invoiceTemplatesFromResponse({ templates: [
      { id: "42", format: "text", template_name: "Invoice", input_table_name: "Sales", can_delete: true, deletion_tables },
    ] });
    assert.equal(libraryTemplates(library, [], "all", "", "Year")[0].canDelete, false);
  }
});

test("invoice handoff accepts one active text template and previews only the matching shared main table", () => {
  const [template] = invoiceTemplatesFromResponse({ templates: [{
    id: "17", format: "text", template_name: "Invoice", input_table_name: "Sales", existing_tables: { root_table: "Sales", lists: [] },
  }] });
  const tables = [{ name: "Sales", profileName: "Shared", columns: [], issued: "main" as const }];
  const params = new URLSearchParams({ section: "templates", editTemplate: "Invoice", profile: "Year",
    invoiceProfile: "Shared", invoiceTable: "Sales", reviewInvoice: "9007199254740993" });
  assert.deepEqual(templateHandoff(params, "Year", [template], tables), { template, invoice: "9007199254740993" });
  assert.equal(templateHandoff(params, "Other", [template], tables), undefined);
  assert.equal(templateHandoff(params, "Year", [], tables), undefined);
  assert.equal(templateHandoff(params, "Year", [template, template], tables), undefined);
  assert.equal(templateHandoff(params, "Year", [{ ...template, format: "typst" }], tables), undefined);
  assert.equal(templateHandoff(params, "Year", [template], [{ ...tables[0], issued: "list" }])?.invoice, null);
  assert.equal(templateHandoff(params, "Year", [template], [...tables, { ...tables[0], profileName: "Year", issued: undefined }])?.invoice, null);
  params.set("invoiceProfile", "Other");
  assert.equal(templateHandoff(params, "Year", [template], tables)?.invoice, null);
  params.delete("editTemplate");
  assert.equal(templateHandoff(params, "Year", [template], tables), undefined);
});
