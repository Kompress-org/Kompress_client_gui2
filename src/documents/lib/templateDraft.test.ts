import assert from "node:assert/strict";
import test from "node:test";
import { invoiceTemplatesFromResponse } from "./invoiceTemplates.ts";
import { textTemplateAttachment } from "./invoiceHydration.ts";
import {
  allowMappingPreview, attachmentChoices, attachmentLinkKey, copyTextDraft, documentTemplateEdited, draftPublication,
  draftRegistrationSignature, importedName, importedText, templateDrafts, templateMappingKey, textDraft,
} from "./templateDraft.ts";

const layout = {
  font_size_pt: 10, paper: "a4", orientation: "portrait",
  margin_top_mm: 25, margin_right_mm: 15, margin_bottom_mm: 20, margin_left_mm: 25,
} as const;
const blank = {
  name: "", table: "", path: "", source: "", layout,
  listRows: {}, positions: {}, values: {}, sampleEdited: false,
};

test("creators can resume new drafts but cannot reopen administrator edits or shared drafts", () => {
  const session = { isCurrent: () => true };
  const local = templateDrafts(session, "books", "creator");
  const admin = templateDrafts(session, "books", "admin");
  const own = local.save({ ...textDraft(layout), name: "Receipt" });
  assert.deepEqual(admin.list(), []);
  admin.save({ ...textDraft(layout), name: "Statement", base: { active: "42", published: null } });
  admin.save({ ...textDraft(layout), name: "Invoice" });
  assert.deepEqual(templateDrafts(session, "books", "creator").list(), [own]);
  assert.equal(own?.profileLocal, true);
});

test("administrators keep drafts for both places in one list and resume each with its own", () => {
  const session = { isCurrent: () => true };
  const drafts = templateDrafts(session, "books", "admin");
  const local = drafts.save({ ...textDraft(layout), name: "Statement", profileLocal: true })!;
  const shared = drafts.save({ ...textDraft(layout), name: "Invoice", createTable: "Invoices" })!;
  assert.deepEqual(templateDrafts(session, "books").list().map(draft => [draft.name, !!draft.profileLocal]), [["Statement", true], ["Invoice", false]]);
  // Changing the place of a saved draft replaces it.
  drafts.save({ ...shared, profileLocal: true, createTable: null });
  drafts.save({ ...local, profileLocal: undefined });
  assert.deepEqual(drafts.list().map(draft => [draft.id, !!draft.profileLocal, draft.createTable]), [[local.id, false, null], [shared.id, true, null]]);
});

test("opening or copying a template starts in the place it came from", () => {
  const item = { format: "text", input_table_name: "Orders", source_code: "saved" };
  const [local, shared] = invoiceTemplatesFromResponse({ templates: [
    { ...item, id: "1", template_name: "Local", profile_local: true }, { ...item, id: "2", template_name: "Shared" },
  ] });
  assert.equal(textDraft(layout, local).profileLocal, true);
  assert.equal(copyTextDraft(textDraft(layout, local), [local, shared]).profileLocal, true);
  assert.ok(!textDraft(layout, shared).profileLocal);
  assert.ok(!copyTextDraft(textDraft(layout, shared), [local, shared]).profileLocal);
  assert.ok(!textDraft(layout).profileLocal);
  // A copy avoids the names of both places, because it can still move.
  const taken = { ...local, templateName: "Shared_copy" };
  assert.equal(copyTextDraft(textDraft(layout, shared), [shared, taken]).name, "Shared_copy_2");
});

test("document drafts protect file, details, source, layout and manual sample changes", () => {
  assert.equal(documentTemplateEdited(blank, undefined, layout), false);
  for (const edit of [
    { path: "invoice.typ" }, { name: "invoice" }, { table: "items" }, { source: "Hello" },
    { layout: { ...layout, margin_top_mm: 15 } }, { listRows: { items: 0 } },
    { positions: { customer: 2 } }, { values: { amount: "" } }, { sampleEdited: true },
  ]) assert.equal(documentTemplateEdited({ ...blank, ...edit }, undefined, layout), true);
  assert.equal(documentTemplateEdited({ ...blank, listRows: { items: 2 }, positions: { customer: 1 } }, undefined, layout), false);
});

test("opening and reverting a saved template is clean for text and Typst", () => {
  const text = { templateName: "receipt", inputTableName: "rows", format: "text" as const, sourceCode: "hello", pdfLayout: { ...layout, font_size_pt: 14 } };
  const opened = { ...blank, name: "receipt", table: "rows", source: "hello", layout: text.pdfLayout };
  assert.equal(documentTemplateEdited(opened, text, layout), false);
  assert.equal(documentTemplateEdited({ ...opened, source: "" }, text, layout), true);
  assert.equal(documentTemplateEdited({ ...opened, layout }, text, layout), true);
  assert.equal(documentTemplateEdited({ ...opened, source: "" }, { ...text, format: "typst" }, layout), false);
});

test("a new preview retains mapping edits only for the same table, fields and version", () => {
  const previous = { inputTableName: "rows", fieldPaths: ["name", "price"], templateVersionId: "" };
  const key = templateMappingKey(previous);
  assert.equal(templateMappingKey({ ...previous, fieldPaths: ["name", "price"] }), key);
  assert.notEqual(templateMappingKey({ ...previous, fieldPaths: ["name|price"] }), key);
  assert.notEqual(templateMappingKey({ ...previous, inputTableName: "sales" }), key);
  assert.notEqual(templateMappingKey({ ...previous, templateVersionId: "2" }), key);
});

test("attachment drafts restore parent links only for the same list, tables and available link", () => {
  const list = { scope: "lines[]", table: "Items", parent: "Orders", links: ["Order", "Replacement"] };
  const match = { kind: "existing" as const, root: "Orders", lists: [list] };
  const links = { [attachmentLinkKey(match.root, list)]: "Replacement" };
  const restored = attachmentChoices({ ...match, lists: [{ ...list }] }, links);
  assert.equal(textTemplateAttachment(match, restored)?.lists[0].parent_link, "Replacement");
  for (const changed of [
    { ...match, root: "Quotes" },
    ...[{ scope: "extras[]" }, { table: "Parts" }, { parent: "Returns" }, { links: ["Order", "Original"] }]
      .map(change => ({ ...match, lists: [{ ...list, ...change }] })),
  ]) {
    assert.equal(textTemplateAttachment(changed, attachmentChoices(changed, links)), undefined);
  }
  assert.equal(textTemplateAttachment(match, attachmentChoices(match, links))?.lists[0].parent_link, "Replacement");
});

test("a dismissed or stale mapping replacement keeps the draft and compatible previews skip the prompt", async () => {
  const draft = { inputTableName: "rows", fieldPaths: ["name"], templateVersionId: "" };
  const changed = { ...draft, fieldPaths: ["price"] };
  const unexpected = async () => assert.fail("unexpected discard prompt");
  assert.equal(await allowMappingPreview(null, changed, false, unexpected, () => true), true);
  assert.equal(await allowMappingPreview(draft, { ...draft }, false, unexpected, () => true), true);
  assert.equal(await allowMappingPreview(draft, changed, false, async () => false, () => true), false);
  assert.equal(await allowMappingPreview(draft, draft, true, async () => false, () => true), false);
  assert.equal(await allowMappingPreview(draft, changed, false, unexpected, () => false), false);
  let current = true;
  assert.equal(await allowMappingPreview(draft, changed, false, async () => { current = false; return true; }, () => current), false);
  assert.equal(await allowMappingPreview(draft, changed, false, async () => true, () => true), true);
});

test("text imports normalize line endings and the leading BOM without parsing or losing broken placeholders", () => {
  const draft = { ...textDraft(layout), name: importedName("Sales 2026.TXT"), source: importedText("\uFEFFHello\r\n{{ incomplete\r\n\r") };
  assert.equal(draft.name, "sales_2026");
  assert.equal(draft.source, "Hello\n{{ incomplete\n\n");
  assert.equal(draft.createTable, null);
  assert.equal(importedText("\uFEFF\uFEFF{{ orders.name }}"), "\uFEFF{{ orders.name }}");
  assert.equal(importedText(""), "");
});

test("private drafts keep source, layout and links in one profile and session without storing preview data", () => {
  let active = true;
  const session = { isCurrent: () => active };
  const drafts = templateDrafts(session, "A");
  const input = {
    ...textDraft(layout), name: "One", source: "{{ Orders.Number }}", root: "Orders",
    parentLinks: { lines: "order_no" }, linkModes: { company: 0 as const }, sample: "private customer",
    positions: { Orders: 1 }, recordId: "42", values: { address: "private address" },
  };
  const first = drafts.save(input)!;
  const second = drafts.save({ ...textDraft(layout), name: "Two", createTable: "Payments" })!;
  assert.notEqual(first.id, second.id);
  const reopened = templateDrafts(session, "A").list();
  assert.equal(reopened[0].source, input.source);
  assert.deepEqual(reopened[0].layout, layout);
  assert.deepEqual(reopened[0].parentLinks, input.parentLinks);
  assert.deepEqual(reopened[0].linkModes, input.linkModes);
  for (const key of ["sample", "recordId", "positions", "values"]) assert.ok(!(key in reopened[0]));
  assert.equal(reopened[1].createTable, "Payments");
  drafts.save({ ...first, source: "updated" });
  assert.equal(drafts.list().length, 2);
  assert.equal(drafts.list()[0].source, "updated");
  assert.deepEqual(templateDrafts(session, "B").list(), []);
  drafts.discard(first.id);
  assert.deepEqual(drafts.list(), [second]);
  active = false;
  assert.deepEqual(drafts.list(), []);
  assert.equal(drafts.save(input), undefined);
  assert.deepEqual(templateDrafts({ isCurrent: () => true }, "A").list(), []);
});

test("editing preserves the active layout while a copy gets its own name and no publication target", () => {
  const templates = invoiceTemplatesFromResponse({ templates: [
    { id: "1", format: "text", template_name: "Invoice", input_table_name: "Orders", source_code: "saved", pdf_layout: { ...layout, margin_left_mm: 12 } },
    { id: "2", format: "text", template_name: "Invoice_copy", input_table_name: "Orders" },
  ] });
  const original = textDraft(layout, templates[0], { active: "1", published: "2" });
  const copy = copyTextDraft({ ...original, id: 8, registered: { id: "4", signature: "pending" } }, templates, {
    root_table: "Orders", lists: [{ collection_path: "lines[]", table_name: "Items", parent_link: "Special" }],
  });
  const match = { kind: "existing" as const, root: "Orders", lists: [{ scope: "lines[]", table: "Items", parent: "Orders", links: ["First", "Special"] }] };
  assert.equal(attachmentChoices(match, copy.parentLinks)["lines[]"], "Special");
  assert.equal(original.layout.margin_left_mm, 12);
  assert.equal(copy.layout.margin_left_mm, 12);
  assert.equal(copy.source, "saved");
  assert.equal(copy.root, "Orders");
  assert.equal(copy.name, "Invoice_copy_2");
  assert.equal(copy.id, 0);
  assert.equal(copy.base, undefined);
  assert.equal(copy.registered, undefined);
  assert.equal(copy.createTable, null);
});

test("publication stops if either head changed and retries only the exact registered revision", () => {
  const base = { active: "1", published: "2" };
  const draft = { ...textDraft(layout), name: "receipt", source: "new", root: "Orders", base };
  const signature = draftRegistrationSignature(draft.name, draft.root, draft.source, layout);
  assert.equal(draftPublication(draft, base, signature), "publish");
  for (const current of [{ ...base, active: null }, { ...base, active: "3" }, { ...base, published: "3" }, { ...base, published: null }]) {
    assert.equal(draftPublication(draft, current, signature), "stale");
  }
  assert.equal(draftPublication(textDraft(layout), base, signature), "stale");
  assert.equal(draftPublication(textDraft(layout), { active: null, published: null }, signature), "publish");
  const pending = { ...draft, registered: { id: "3", signature } };
  const store = templateDrafts({ isCurrent: () => true }, "Year");
  store.save(pending);
  const [resumed] = store.list();
  const current = { ...base, published: "3" };
  assert.equal(draftPublication(resumed, current, signature), "retry");
  assert.equal(draftPublication(resumed, { ...current, active: "4" }, signature), "stale");
  assert.equal(draftPublication(resumed, { ...current, published: "4" }, signature), "stale");
  for (const change of [{ name: "other" }, { root: "Sales" }, { source: "changed" }, { layout: { ...layout, margin_top_mm: 9 } }]) {
    const changed = { ...draft, ...change };
    const next = draftRegistrationSignature(changed.name, changed.root, changed.source, changed.layout);
    assert.equal(draftPublication(resumed, current, next), "stale");
  }
});
