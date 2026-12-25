import assert from "node:assert/strict";
import test from "node:test";
import { attachDocument, attachmentTarget, attachmentLimitMiB, sharedAttachmentTarget, XmlDirection, type XmlMapping } from "./attachments.ts";

const group = "cac:AdditionalDocumentReference";
const file = group + "/cac:Attachment/cbc:EmbeddedDocumentBinaryObject";
const mapping: XmlMapping = {
  namespaces: [
    { prefix: "cac", uri: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" },
    { prefix: "cbc", uri: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" },
  ],
  name: "Peppol self-billing invoice", profile_name: "company", table_name: "einvoices", root_element: "Invoice",
  nodes: [
    { path: group, repeat_table: "einvoice_attachments", column: "Invoice", via_column: "", direction: XmlDirection.Export },
    ...[[group + "/cbc:ID", "Document ID"], [file, "Content"], [file + "/@mimeCode", "MIME type"],
      [file + "/@filename", "File name"]].map(([path, column]) =>
      ({ path, column, via_column: "", repeat_table: "", direction: XmlDirection.Both })),
  ],
};

test("attachments link to the selected saved mapping's source record and preserve bytes", async () => {
  const data = Uint8Array.from({ length: 65537 }, (_, i) => i % 256);
  const file = { name: "Príloha.PdF", type: "", size: data.length, arrayBuffer: async () => data.buffer };
  for (const [table, column] of [["Files", "Document"], ["Prílohy", "Faktúra"]]) {
    const renamed = { ...mapping, table_name: "Documents", nodes: mapping.nodes.map(node =>
      node.repeat_table ? { ...node, repeat_table: table, column } : node) };
    const writes: unknown[] = [];
    const result = await attachDocument(attachmentTarget(renamed)!, 42, file, () => true,
      async (target, row) => writes.push({ target, row }));
    assert.equal(result, "postman-attachment-added");
    assert.deepEqual(writes, [{ target: table, row: {
      [column]: "42", "Document ID": file.name, "File name": file.name, "MIME type": "application/pdf",
      Content: Buffer.from(data).toString("base64"),
    } }]);
  }
});

test("the picker records file metadata and leaves permitted MIME types to the validators", async () => {
  for (const [name, type, expected] of [
    ["note.txt", "text/plain;charset=utf-8", "text/plain"],
    ["receipt", "application/xml", "application/xml"],
    ["data.unknown", "", "application/octet-stream"],
    ["data.CSV", "application/vnd.ms-excel", "text/csv"],
    ["list.xlsx", "application/zip", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["list.ods", "", "application/vnd.oasis.opendocument.spreadsheet"],
    ["photo.jpeg", "application/octet-stream", "image/jpeg"],
    ["scan.png", "image/png", "image/png"],
  ]) {
    const file = { name, type, size: 1, arrayBuffer: async () => new ArrayBuffer(1) };
    const writes: string[] = [];
    const result = await attachDocument(attachmentTarget(mapping)!, 42, file, () => true,
      async (_, row) => writes.push(row["MIME type"]));
    assert.equal(result, "postman-attachment-added");
    assert.deepEqual(writes, [expected]);
  }
});

test("attachment size and name limits apply before the file is read", async () => {
  const fail = async () => assert.fail("unexpected read or write");
  const check = (name: string, size: number) => attachDocument(attachmentTarget(mapping)!, 1,
    { name, type: "text/csv", size, arrayBuffer: fail }, () => true, fail);
  for (const size of [0, attachmentLimitMiB * 1024 * 1024 + 1]) {
    assert.equal(await check("test.csv", size), "postman-attachment-size");
  }
  for (const name of ["", ".", "..", " test.csv", "test.csv ", "../c.csv", "foo\\bar.png", "a\nb.jpg"]) {
    assert.equal(await check(name, 100), "postman-attachment-name");
  }
});

test("changing the workspace or source while reading discards the attachment", async () => {
  let current = true;
  const result = await attachDocument(attachmentTarget(mapping)!, 42, {
    name: "one.csv", type: "text/csv", size: 1, arrayBuffer: async () => { current = false; return new ArrayBuffer(1); },
  }, () => current, async () => assert.fail("stale attachment write"));
  assert.equal(result, undefined);
});

test("a credit note project and attachments share the reference element", () => {
  const credit = { ...mapping, root_element: "CreditNote", nodes: [
    { ...mapping.nodes[1], column: "Project reference" },
    ...mapping.nodes.map(node => ({ ...node, path: node.path.replace(group, group + "[2]") })),
  ] };
  assert.deepEqual(sharedAttachmentTarget([mapping, credit]), attachmentTarget(mapping));
  assert.equal(attachmentTarget({ ...credit, nodes: [...credit.nodes, ...mapping.nodes] }), undefined);
});

test("attachment fields follow mapping aliases and namespace URIs", () => {
  const renamed = { ...mapping, namespaces: mapping.namespaces.map(ns => ({ ...ns, prefix: "x" + ns.prefix })),
    nodes: mapping.nodes.map(node => ({ ...node, path: node.path.replaceAll("cac:", "xcac:").replaceAll("cbc:", "xcbc:"),
      column: "Our " + node.column })) };
  assert.equal(attachmentTarget(renamed)?.content, "Our Content");
  assert.equal(sharedAttachmentTarget([mapping, renamed]), undefined);
  assert.deepEqual(sharedAttachmentTarget([mapping, { ...mapping, root_element: "CreditNote" }]), attachmentTarget(mapping));
  assert.equal(attachmentTarget({ ...mapping, namespaces: [] }), undefined);
  assert.equal(attachmentTarget({ ...mapping, nodes: [...mapping.nodes, ...mapping.nodes] }), undefined);
  for (const node of mapping.nodes) {
    const changed = (fields: object) => ({ ...mapping, nodes: mapping.nodes.map(item => item === node ? { ...item, ...fields } : item) });
    assert.equal(attachmentTarget(changed({ direction: XmlDirection.Import })), undefined);
    assert.equal(attachmentTarget(changed({ via_column: "Original invoice" })), undefined);
    assert.equal(attachmentTarget(changed({ column: "" })), undefined);
    assert.equal(attachmentTarget(changed({ repeat_table: node.repeat_table ? "" : "Other" })), undefined);
  }
});
