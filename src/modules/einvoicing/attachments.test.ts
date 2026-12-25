import assert from "node:assert/strict";
import test from "node:test";
import { attachDocument, attachmentTarget, attachmentLimitMiB, exportsAttachments, XmlDirection, type XmlMapping } from "./attachments.ts";

test("attachments link to the selected saved mapping's source record and preserve bytes", async () => {
  const data = Uint8Array.from({ length: 65537 }, (_, i) => i % 256);
  const file = { name: "Príloha.PdF", size: data.length, arrayBuffer: async () => data.buffer };
  assert.equal(attachmentTarget("inbox_invoices"), undefined);
  assert.equal(attachmentTarget(), undefined);
  for (const [source, table, column] of [
    ["einvoices", "einvoice_attachments", "Invoice"],
    ["einvoice_credit_notes", "einvoice_credit_note_attachments", "Credit note"],
    ["einvoice_corrections", "einvoice_correction_attachments", "Correction"],
  ]) {
    const writes: unknown[] = [];
    const result = await attachDocument(attachmentTarget(source)!, 42, file, () => true,
      async (target, row) => writes.push({ target, row }));
    assert.equal(result, "postman-attachment-added");
    assert.deepEqual(writes, [{ target: table, row: {
      [column]: "42", "Document ID": file.name, "File name": file.name, "MIME type": "application/pdf",
      Content: Buffer.from(data).toString("base64"),
    } }]);
  }
});

test("attachment size and name limits apply before the file is read", async () => {
  const fail = async () => assert.fail("unexpected read or write");
  const check = (name: string, size: number) => attachDocument(attachmentTarget("einvoices")!, 1,
    { name, size, arrayBuffer: fail }, () => true, fail);
  for (const size of [0, attachmentLimitMiB * 1024 * 1024 + 1]) {
    assert.equal(await check("test.csv", size), "postman-attachment-size");
  }
  for (const name of ["bad.exe", "foo.pdf.exe", "pdf", "../c.csv", "foo\\bar.png", "a\nb.jpg"]) {
    assert.equal(await check(name, 100), "postman-attachment-type");
  }
});

test("changing the workspace or source while reading discards the attachment", async () => {
  let current = true;
  const result = await attachDocument(attachmentTarget("einvoices")!, 42, {
    name: "one.csv", size: 1, arrayBuffer: async () => { current = false; return new ArrayBuffer(1); },
  }, () => current, async () => assert.fail("stale attachment write"));
  assert.equal(result, undefined);
});

test("the selected mapping must export the attachment repeat, link, content and metadata", () => {
  const group = "cac:AdditionalDocumentReference";
  const file = group + "/cac:Attachment/cbc:EmbeddedDocumentBinaryObject";
  const mapping: XmlMapping = {
    name: "Peppol self-billing invoice", profile_name: "company", table_name: "einvoices", root_element: "Invoice",
    nodes: [
      { path: group, repeat_table: "einvoice_attachments", column: "Invoice", via_column: "", direction: XmlDirection.Export },
      ...[[group + "/cbc:ID", "Document ID"], [file, "Content"], [file + "/@mimeCode", "MIME type"],
        [file + "/@filename", "File name"]].map(([path, column]) =>
        ({ path, column, via_column: "", repeat_table: "", direction: XmlDirection.Both })),
    ],
  };
  assert.ok(exportsAttachments(mapping));
  assert.equal(exportsAttachments({ ...mapping, nodes: [] }), false);
  assert.equal(exportsAttachments({ ...mapping, table_name: "einvoice_credit_notes" }), false);
  for (const node of mapping.nodes) {
    const changed = (fields: object) => ({ ...mapping, nodes: mapping.nodes.map(item => item === node ? { ...item, ...fields } : item) });
    assert.equal(exportsAttachments(changed({ direction: XmlDirection.Import })), false);
    assert.equal(exportsAttachments(changed({ via_column: "Original invoice" })), false);
    assert.equal(exportsAttachments(changed({ column: "Other" })), false);
    assert.equal(exportsAttachments(changed({ repeat_table: "Other" })), false);
  }
});
