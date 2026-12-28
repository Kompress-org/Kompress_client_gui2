import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import { ublNamespaces } from "../attachments.ts";
import { embeddedFiles } from "./files.ts";

const { FileList } = loadSource("modules/einvoicing/received/ReceivedFiles") as typeof import("./ReceivedFiles");
const { aggregate, basic } = ublNamespaces;
type Node = {
  namespaceURI: string; localName: string; children: Node[]; textContent: string; getAttribute: (name: string) => string | null;
};
const node = (namespaceURI: string, localName: string, content: Node[] | string, attributes: Record<string, string> = {}): Node => ({
  namespaceURI, localName, children: typeof content === "string" ? [] : content,
  textContent: typeof content === "string" ? content : "", getAttribute: name => attributes[name] ?? null,
});
const reference = (id: string, description: string, content: string, attributes: Record<string, string>) =>
  node(aggregate, "AdditionalDocumentReference", [
    node(basic, "ID", id), node(basic, "DocumentDescription", description),
    node(aggregate, "Attachment", [node(basic, "EmbeddedDocumentBinaryObject", content, attributes)]),
  ]);

test("files inside a received invoice are listed with their description and a safe name", () => {
  const files = embeddedFiles("<Invoice/>", () => node("", "Invoice", [
    reference("1", "Delivery note", " AAEC\n Aw== ", { mimeCode: "application/pdf", filename: "../../private/note.pdf" }),
    reference("photo", "", "AA==", { mimeCode: "image/jpeg" }),
    reference("tool", "", "AA==", { mimeCode: "application/x-msdownload", filename: "invoice.pdf.exe" }),
    node(aggregate, "AdditionalDocumentReference", [node(basic, "ID", "A contract without a file")]),
    reference("elsewhere", "", "", { mimeCode: "text/csv", filename: "empty.csv" }),
  ]));
  assert.deepEqual(files, [
    { name: "note.pdf", extension: "pdf", description: "Delivery note", content: "AAECAw==" },
    { name: "photo", extension: "jpg", description: "", content: "AA==" },
    { name: "invoice.pdf.exe", extension: undefined, description: "", content: "AA==" },
  ]);
  const html = renderToStaticMarkup(createElement(FileList, { files, error: "", open() {}, save() {} }));
  assert.equal(html.match(/>Open<\/button>/g)?.length, 2);
  assert.equal(html.match(/>Save<\/button>/g)?.length, 3);
  assert.match(html, /Delivery note/);
  assert.equal(renderToStaticMarkup(createElement(FileList, { files: [], error: "", open() {}, save() {} })), "");
});
