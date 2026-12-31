import assert from "node:assert/strict";
import test from "node:test";
import { textTemplateAttachment } from "./invoiceHydration.ts";
import { attachmentChoices, attachmentLinkKey, importedText } from "./templateDraft.ts";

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
  assert.equal(importedText("\uFEFFHello\r\n{{ incomplete\r\n\r"), "Hello\n{{ incomplete\n\n");
  assert.equal(importedText("\uFEFF\uFEFF{{ orders.name }}"), "\uFEFF{{ orders.name }}");
  assert.equal(importedText(""), "");
});
