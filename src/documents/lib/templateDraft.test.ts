import assert from "node:assert/strict";
import test from "node:test";
import { textTemplateAttachment } from "./invoiceHydration.ts";
import {
  attachmentChoices, attachmentLinkKey, documentTemplateEdited, importedName, importedText, textDraft,
} from "./templateDraft.ts";

const layout = {
  font_size_pt: 10, paper: "a4", orientation: "portrait",
  margin_top_mm: 25, margin_right_mm: 15, margin_bottom_mm: 20, margin_left_mm: 25,
} as const;
const blank = {
  name: "", table: "", path: "", source: "", layout,
};

test("document drafts protect file, details, source and layout changes", () => {
  assert.equal(documentTemplateEdited(blank, undefined, layout), false);
  for (const edit of [
    { path: "invoice.typ" }, { name: "invoice" }, { table: "items" }, { source: "Hello" },
    { layout: { ...layout, margin_top_mm: 15 } },
  ]) assert.equal(documentTemplateEdited({ ...blank, ...edit }, undefined, layout), true);
});

test("opening and reverting a saved template is clean for text and Typst", () => {
  const text = { templateName: "receipt", inputTableName: "rows", format: "text" as const, sourceCode: "hello", pdfLayout: { ...layout, font_size_pt: 14 } };
  const opened = { ...blank, name: "receipt", table: "rows", source: "hello", layout: text.pdfLayout };
  assert.equal(documentTemplateEdited(opened, text, layout), false);
  assert.equal(documentTemplateEdited({ ...opened, source: "" }, text, layout), true);
  assert.equal(documentTemplateEdited({ ...opened, layout }, text, layout), true);
  assert.equal(documentTemplateEdited({ ...opened, source: "" }, { ...text, format: "typst" }, layout), false);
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

test("text imports normalize line endings and the leading BOM without parsing or losing broken placeholders", () => {
  const draft = { ...textDraft(layout), name: importedName("Sales 2026.TXT"), source: importedText("\uFEFFHello\r\n{{ incomplete\r\n\r") };
  assert.equal(draft.name, "sales_2026");
  assert.equal(draft.source, "Hello\n{{ incomplete\n\n");
  assert.equal(importedText("\uFEFF\uFEFF{{ orders.name }}"), "\uFEFF{{ orders.name }}");
  assert.equal(importedText(""), "");
});
