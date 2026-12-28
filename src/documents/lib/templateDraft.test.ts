import assert from "node:assert/strict";
import test from "node:test";
import { textTemplateAttachment } from "./invoiceHydration.ts";
import { allowMappingPreview, attachmentChoices, attachmentLinkKey, documentTemplateEdited, templateMappingKey } from "./templateDraft.ts";

const layout = {
  font_size_pt: 10, paper: "a4", orientation: "portrait",
  margin_top_mm: 25, margin_right_mm: 15, margin_bottom_mm: 20, margin_left_mm: 25,
} as const;
const blank = {
  name: "", table: "", path: "", source: "", layout,
  listRows: {}, positions: {}, values: {}, sampleEdited: false,
};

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
