import assert from "node:assert/strict";
import test from "node:test";
import { closingPostings, invoiceTemplatesFromResponse, libraryTemplates, mappingFields, namedTemplate, profileTemplateSources, templateAccess, templateSetup, templatesInScope, sameTemplateHeads, templateHandoff, templateHeads, templateUpdateVersion, textTemplateNotice, unboundFields } from "./invoiceTemplates.ts";
import { attachmentMapping, matchTextTemplateTables, textTemplateAttachment } from "./invoiceHydration.ts";

test("normalizes template catalogues across protobuf JSON naming", () => {
  assert.deepEqual(invoiceTemplatesFromResponse({ templates: [
    { id: "9007199254740993", template_id: "9007199254740995", format: "typst", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", rendererVersion: "0.13" },
    { id: "42", template_id: "21", format: "text", template_name: "invoice", input_table_name: "invoices", version: 3, source_code: "three", source_sha256: "abc", created_at: "now", field_bindings: [
      { field_path: "customer.name", collection_path: "", column_name: "customer", source_table_name: "customers", source_column_name: "name" },
    ] },
    { template_name: "", input_table_name: "broken" },
    { template_name: "unknown", format: "invalid", input_table_name: "orders" },
  ] }), [
    { format: "text", templateId: "21", templateVersionId: "42", templateName: "invoice", inputTableName: "invoices", version: 3, sourceCode: "three", compilerVersion: "", sourceSha256: "abc", createdAt: "now", pdfLayout: null, fieldPaths: [], boundFields: ["customer.name"] },
    { format: "typst", templateId: "9007199254740995", templateVersionId: "9007199254740993", templateName: "receipt", inputTableName: "receipts", version: 2, sourceCode: "two", compilerVersion: "0.13", sourceSha256: "", createdAt: "", pdfLayout: null, fieldPaths: [], boundFields: [] },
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
    const published = templateSetup(template.fieldPaths, template.inputTableName, profile, tables);
    assert.equal(published.kind, "attach");
    assert.deepEqual(textTemplateAttachment(published.match, {}), {
      root_table: "Orders", lists: [{ collection_path: "lines[]", table_name: "Goods", parent_link: profile }],
    });
  }
  assert.equal(templateSetup(template.fieldPaths, "Other", "first", tables).kind, "attach");
  // The input table is here, but the list table is not. Creating Orders again would fail.
  assert.equal(templateSetup(template.fieldPaths, "Orders", "first", [tables[0]]).kind, "map");
  assert.equal(templateSetup(template.fieldPaths, "Orders", "third", tables).kind, "create");
});

test("one catalogue keeps same-name text and Typst revisions separate", () => {
  const catalogue = invoiceTemplatesFromResponse({ templates: [
    { id: "11", template_id: "1", format: "typst", template_name: "Order", input_table_name: "Orders" },
    { id: "22", template_id: "2", format: "text", template_name: "Order", input_table_name: "Orders" },
  ] });
  const active = [{ ...catalogue[1], templateVersionId: "20", inputTableName: "Zakazky" }];
  assert.equal(libraryTemplates(catalogue, active, "all", "").length, 2);
  assert.equal(libraryTemplates(catalogue, active, "inactive", "")[0].current.format, "typst");
  assert.equal(libraryTemplates(catalogue, active, "active", "Zakazky")[0].published.templateVersionId, "22");
  assert.deepEqual(templateHeads("Order", catalogue, active, "text"), { active: "20", published: "22" });
});

test("adding a field keeps the saved mapping even when a column matches the template name", () => {
  const tables = [{ name: "Orders", profileName: "shop", columns: ["Number", "Reference", "Date"].map(name => ({ name, fieldType: "text" })) }];
  for (const format of ["text", "typst"]) {
    const [active] = invoiceTemplatesFromResponse({ templates: [{
      format, id: "24", template_name: "Invoice", input_table_name: "Orders",
      existing_tables: { root_table: "Orders", lists: [] },
      field_bindings: [{ field_path: "Orders.Number", column_name: "Reference", source_table_name: "", source_column_name: "" }],
    }] });
    const selection = attachmentMapping(["Orders.Number", "Orders.Date"], tables, "shop", {}, "Orders", active.existingTables, active.customFields);
    assert.deepEqual(selection.mapping?.fieldBindings.map(binding => binding.column_name), ["Reference", "Date"]);
    const removed = [{ ...tables[0], columns: tables[0].columns.filter(item => item.name !== "Reference") }];
    assert.equal(attachmentMapping(["Orders.Number"], removed, "shop", {}, "Orders", active.existingTables, active.customFields).mapping, undefined);
  }
});

test("a creating template maps only new fields and keeps its root and collection links", () => {
  const generated = { root_table: "Orders", lists: [{ collection_path: "lines[]", table_name: "Items", parent_link: "Order" }] };
  const tables = [
    { profileName: "shop", name: "Orders", columns: [{ name: "Note", fieldType: "text" }] },
    { profileName: "shop", name: "Items", columns: [
      { name: "Order", fieldType: "link", linkTarget: "Orders" },
      { name: "Other", fieldType: "link", linkTarget: "Orders" },
      { name: "Code", fieldType: "text" },
    ] },
  ];
  for (const format of ["text", "typst"]) {
    const [active] = invoiceTemplatesFromResponse({ templates: [{
      format, id: "24", template_name: "Invoice", input_table_name: "Orders", generated_tables: generated,
      field_bindings: [{ field_path: "number" }, { field_path: "lines[].item" }],
    }] });
    const { fields, unsupported } = mappingFields(["number", "Note", "lines[].item", "lines[].Code"], active);
    assert.deepEqual(fields, ["Note", "lines[].Code"]);
    assert.deepEqual(unsupported, []);
    const choice = attachmentMapping(fields, tables, "shop", {}, "Other", active.generatedTables);
    assert.deepEqual(choice.mapping?.existingTables, generated);
    assert.deepEqual(choice.mapping?.fieldBindings.map(field => field.column_name), ["Note", "Code"]);
    assert.ok(choice.controls.find(c => c.label === "Items → Orders")?.fixed);
    assert.deepEqual(mappingFields(["lines[].tax[].rate"], active).unsupported, ["lines[].tax[].rate"]);
  }
});

test("an unknown renderer never falls back to Typst", () => {
  const input = { id: "11", template_name: "Order", input_table_name: "Orders" };
  assert.deepEqual(invoiceTemplatesFromResponse({ templates: [input, { ...input, format: "pdf" }] }), []);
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
    { id: "1", format: "text", template_name: "invoice", input_table_name: "invoices", source_code: "{{number}}",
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
    { template_name: "Invoice", format: "text", input_table_name: "Orders", issue_closure },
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
  assert.equal(libraryTemplates(catalogue, enabled, "all", "").length, 2);
  const [row] = libraryTemplates(catalogue, enabled, "active", "sale");
  assert.equal(row.current.sourceCode, "active");
  assert.equal(row.published.templateVersionId, "11");
  assert.equal(libraryTemplates(catalogue, enabled, "inactive", "RECEIPT")[0].current.templateName, "Receipt");
  assert.deepEqual(libraryTemplates(catalogue, enabled, "drafts", ""), []);
  const heads = templateHeads("  invoice ", catalogue, enabled);
  assert.deepEqual(heads, { active: "9", published: "11" });
  assert.ok(!sameTemplateHeads(heads, templateHeads("Invoice", catalogue, [])));
  assert.ok(!sameTemplateHeads(heads, templateHeads("Invoice", [], enabled)));
});

test("profile creators can delete their own templates and only administrators can edit", () => {
  for (const format of ["text", "typst"]) {
    const base = { format, template_name: "Invoice", input_table_name: "Sales", existing_tables: { root_table: "Sales", lists: [] } };
    const enabled = invoiceTemplatesFromResponse({ templates: [
      { ...base, id: "9007199254740993", profile_local: true, owned_by_me: true },
      { ...base, id: "9", template_name: "Shared", profile_local: false },
    ] });
    const [mine, shared] = enabled;
    assert.equal(mine.templateVersionId, "9007199254740993");
    const [row] = libraryTemplates([], enabled, "active", "", "creator");
    assert.ok(!row.canEdit && row.canDelete);
    assert.deepEqual(libraryTemplates([shared], enabled, "all", "", "creator").map(item => item.current), [mine]);
    assert.deepEqual(libraryTemplates([], enabled, "all", "", "admin").map(item => item.current), [mine, shared]);
    const other = { ...mine, ownedByMe: false };
    const [locked] = libraryTemplates([], [other], "all", "", "creator");
    assert.ok(!locked.canEdit && !locked.canDelete);
    const [admin] = libraryTemplates([], [other], "all", "", "admin");
    assert.ok(admin.canEdit && admin.canDelete);
  }
});

test("administrators see both places in one list and each template keeps its own actions", () => {
  for (const format of ["text", "typst"]) {
    const base = { format, input_table_name: "Sales", existing_tables: { root_table: "Sales", lists: [] } };
    const catalogue = invoiceTemplatesFromResponse({ templates: [
      { ...base, id: "12", template_id: "1", template_name: "Active" },
      { ...base, id: "20", template_id: "2", template_name: "Inactive" },
    ] });
    const enabled = invoiceTemplatesFromResponse({ templates: [
      { ...base, id: "11", template_id: "1", template_name: "Active", profile_local: false },
      { ...base, id: "30", template_id: "3", template_name: "Local", profile_local: true, has_issued_documents: true },
    ] });
    const names = (filter: "all" | "active" | "inactive" | "drafts", access?: "admin" | "creator") =>
      libraryTemplates(catalogue, enabled, filter, "", access).map(row => row.current.templateName);
    assert.deepEqual(names("all"), ["Active", "Inactive", "Local"]);
    assert.deepEqual(names("active"), ["Active", "Local"]);
    assert.deepEqual(names("inactive"), ["Inactive"]);
    assert.deepEqual(names("drafts"), []);
    for (const filter of ["all", "active"] as const) assert.deepEqual(names(filter, "creator"), ["Local"]);
    assert.deepEqual(names("inactive", "creator"), []);

    const [active, inactive, local] = libraryTemplates(catalogue, enabled, "all", "");
    assert.equal(active.current.templateVersionId, "11");
    assert.equal(active.published.templateVersionId, "12");
    assert.ok(active.canEdit && active.canDelete && !active.canDetach);
    assert.equal(inactive.canEdit, format === "text");
    assert.ok(local.canEdit && local.canDelete && local.canDetach);
    assert.deepEqual([active, inactive, local].map(row => templateAccess("admin", row.current.profileLocal)), [undefined, undefined, "admin"]);
    assert.equal(templateAccess("creator", active.current.profileLocal), "creator");
    const [own] = libraryTemplates(catalogue, enabled, "all", "", "creator");
    assert.ok(!own.canEdit && !own.canDelete && !own.canDetach);
  }
});

test("a name used in the other place stays a separate row and is still found as a conflict", () => {
  const item = { format: "text", template_name: "Invoice", input_table_name: "Sales" };
  // Without a template ID the place has to keep the two apart.
  const catalogue = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "10" }] });
  const enabled = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "20", input_table_name: "Orders", profile_local: true }] });
  const rows = libraryTemplates(catalogue, enabled, "all", "");
  assert.deepEqual(rows.map(row => [row.current.templateVersionId, row.active?.templateVersionId]), [["10", undefined], ["20", "20"]]);
  assert.equal(libraryTemplates(catalogue, enabled, "inactive", "")[0].current.templateVersionId, "10");

  assert.deepEqual(templatesInScope(enabled, false), []);
  assert.deepEqual(templatesInScope(enabled, true), enabled);
  // Publishing to the shared library meets the profile's template, and the other way round.
  assert.equal(namedTemplate(templatesInScope(enabled, true), " invoice ")?.inputTableName, "Orders");
  const shared = invoiceTemplatesFromResponse({ templates: [{ ...item, id: "9", profile_local: false }] });
  assert.equal(namedTemplate(templatesInScope(shared, false), "INVOICE")?.inputTableName, "Sales");
  assert.equal(namedTemplate(templatesInScope(shared, true), "Invoice"), undefined);
  // A new version in the library is no change of the profile's own template.
  assert.deepEqual(templateHeads("Invoice", [], templatesInScope(enabled, true), "text"), { active: "20", published: null });
});

test("profile templates use readable local tables and follow readable links only", () => {
  const permissions = [
    { object: "data:books/Orders", action: "read" }, { object: "data:books/Tax", action: "export" },
    { object: "data:global/*", action: "read" }, { object: "data:global/Private", action: "deny_read" },
  ];
  const sources = profileTemplateSources("books", permissions, [
    { name: "Orders", columns: [{ name: "Buyer", fieldType: "text", linkTarget: "Contacts" }] },
    { name: "Lines", columns: [{ name: "Order", fieldType: "text", linkTarget: "Orders" }, { name: "Price", fieldType: "text" }] },
    { name: "Tax", columns: [] },
    { profileName: "global", name: "Contacts", columns: [{ name: "Name", fieldType: "text" }] },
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

test("invoice handoff accepts either active template format and previews only the matching shared main table", () => {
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
  const typst = { ...template, format: "typst" as const };
  assert.deepEqual(templateHandoff(params, "Year", [typst], tables), { template: typst, invoice: "9007199254740993" });
  assert.equal(templateHandoff(params, "Year", [typst, template], tables), undefined);
  assert.equal(templateHandoff(params, "Year", [template], [{ ...tables[0], issued: "list" }])?.invoice, null);
  assert.equal(templateHandoff(params, "Year", [template], [...tables, { ...tables[0], profileName: "Year", issued: undefined }])?.invoice, null);
  params.set("invoiceProfile", "Other");
  assert.equal(templateHandoff(params, "Year", [template], tables)?.invoice, null);
  params.delete("editTemplate");
  assert.equal(templateHandoff(params, "Year", [template], tables), undefined);
});

test("layout updates follow the saved template ID even when a name is reused", () => {
  const saved = { id: "41", template_id: "9007199254740993", template_name: "Invoice" };
  const entry = { id: "42", format: "text", template_name: saved.template_name, input_table_name: "Orders" };
  const unrelated = invoiceTemplatesFromResponse({ templates: [{ ...entry, template_id: "9007199254740992" }] });
  assert.equal(templateUpdateVersion(unrelated, saved), undefined);
  const related = invoiceTemplatesFromResponse({ templates: [{ ...entry, template_id: saved.template_id, template_name: "Renamed" }] });
  assert.equal(templateUpdateVersion([...unrelated, ...related], saved), "42");
  assert.equal(templateUpdateVersion(related, { ...saved, id: "42" }), undefined);
  assert.equal(templateUpdateVersion(invoiceTemplatesFromResponse({ templates: [entry] }), { ...saved, template_id: "" }), undefined);
});

test("only administrators can detach issued profile templates while owners can still request deletion", () => {
  for (const format of ["text", "typst"]) {
    const item = { id: "42", template_id: "31", format, template_name: "Invoice", input_table_name: "Orders",
      existing_tables: { root_table: "Orders", lists: [] }, profile_local: true, owned_by_me: true };
    const enabled = invoiceTemplatesFromResponse({ templates: [{ ...item, has_issued_documents: true }] });
    const [admin] = libraryTemplates([], enabled, "active", "", "admin");
    assert.ok(admin.canDetach && admin.canDelete);
    const [owner] = libraryTemplates([], enabled, "active", "", "creator");
    assert.ok(owner.canDelete && !owner.canDetach && !owner.canEdit);
    const draftOnly = invoiceTemplatesFromResponse({ templates: [{ ...item, has_issued_documents: false }] });
    const [unused] = libraryTemplates([], draftOnly, "active", "", "admin");
    assert.ok(unused.canDelete && !unused.canDetach);
    const shared = invoiceTemplatesFromResponse({ templates: [{ ...item, profile_local: false, has_issued_documents: true }] });
    assert.equal(libraryTemplates(shared, shared, "active", "")[0].canDetach, false);
  }
});
