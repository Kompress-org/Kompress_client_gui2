import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { InvoiceTemplate } from "../printed/model";
import type { RecordInvoice, RecordInvoices } from "./api";

const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");
const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
const { DocumentFormat } = loadSource("modules/einvoicing/printed/model") as typeof import("../printed/model");
const { recordDocumentsApi, StandardDocument } = loadSource("modules/einvoicing/record_documents/api") as typeof import("./api");
const { conditionText, documentFilePrefix, invoiceActionLabel, invoiceActions, invoiceState } =
  loadSource("modules/einvoicing/record_documents/model") as typeof import("./model");
const { InvoiceItems } =
  loadSource("modules/einvoicing/record_documents/RecordDocumentsMenu") as typeof import("./RecordDocumentsMenu");
const { InvoiceCard } =
  loadSource("modules/einvoicing/record_documents/RecordDocumentsSection") as typeof import("./RecordDocumentsSection");
const { NoInvoice } = loadSource("modules/einvoicing/record_documents/NoInvoice") as typeof import("./NoInvoice");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const template = (template_name: string, may_use = true, format: InvoiceTemplate["format"] = DocumentFormat.PlainText): InvoiceTemplate =>
  ({ profile_name: "rok_2027", template_name, template_revision_id: "9007199254740997", may_use, format });
const record: RecordInvoice = {
  open: true, issue_id: "0",
  invoice: {
    record_id: "9007199254740995", number: "27101", customer: "Hotel", total: { amount: "45.60", currency: "EUR" }, issue_date: "2027-01-05",
    recipient_participant_id: "", unreadable: false, source_profile: "rok_2027", templates: [template("CMR"), template("Tajná", false)],
  },
};
const issued: RecordInvoice = { ...record, open: false, issue_id: "7" };
const labels = (...keys: string[]) => keys.map(key => translate(key));

test("a draft offers every document, an issued invoice its archived files and one at a provider only prints", () => {
  const names = (from: RecordInvoice) => invoiceActions(from, false).map(invoiceActionLabel);
  const [shared, choose, xml] = [["record-docs-delivery-note", "record-docs-proforma"], "record-docs-choose", "outgoing-preview-xml"];
  assert.deepEqual(names(record), labels("record-docs-invoice", ...shared, choose, xml));
  assert.deepEqual(names(issued), labels("record-docs-original", ...shared, choose, xml));
  assert.deepEqual(names({ ...record, open: false }), labels("record-docs-invoice", ...shared, choose));
  assert.equal(invoiceState(record), translate("outgoing-draft"));
  assert.equal(invoiceState(issued), translate("outgoing-issued"));
  assert.equal(invoiceState({ open: false, issue_id: "0" }), "");
  assert.equal(documentFilePrefix({ kind: "standard", document: StandardDocument.DeliveryNote }), "delivery-note");
  assert.equal(documentFilePrefix({ kind: "template" }, "CMR"), "CMR");
});

test("a record without anything to print says what it needs", () => {
  assert.equal(conditionText({ column: "Stav", values: ["k"], filled: false }), "Stav = k");
  const invoices: RecordInvoices = { table_name: "", invoices: [], may_issue: false, followed: true, conditions: [{ column: "Stav", values: ["k"], filled: false }] };
  const none = { documents: [], templates: [] };
  const html = (found: Parameters<typeof NoInvoice>[0]) => renderToStaticMarkup(createElement(NoInvoice, found));
  assert.ok(html({ invoices, own: none }).includes(translate("record-docs-none")) && html({ invoices }).includes("Stav = k"));
  const unfollowed = { ...invoices, followed: false, conditions: [] };
  for (const found of [{ invoices: unfollowed, own: none }, { invoices: unfollowed }, { own: none }]) {
    assert.ok(html(found).includes(translate("record-docs-nothing")));
  }
  assert.equal(html({ invoices: { ...invoices, invoices: [record] }, own: none }), "");
});

test("printing names the invoice row and the chosen layout, and never writes", async t => {
  const calls: { command: string; args: any }[] = [];
  const pdf = new TextEncoder().encode("%PDF-1.7\nŽilina\n%%EOF\n");
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    calls.push({ command, args });
    return Uint8Array.from([...new TextEncoder().encode('{"pages":2,"warnings":["Chýba objednávka"],"issue":{"id":"7","pdf_sha256":"kept"},"pdf_unavailable":""}\n'), ...pdf]).buffer;
  });
  const files = (choice: Parameters<typeof recordDocumentsApi.files>[2], template?: InvoiceTemplate, from = record) =>
    recordDocumentsApi.files("global", from, choice, "sk", template);
  assert.deepEqual(await files({ kind: "standard", document: StandardDocument.DeliveryNote }),
    { pdf, xml: "", pages: undefined, pdfUnavailable: "", xmlUnavailable: "", warnings: ["Chýba objednávka"] });
  assert.equal(await files({ kind: "template" }), undefined, "nothing is read before a template is picked");
  // A text template is made for one page, so its page count is a warning. Typst flows over pages by design.
  const [text, typst] = [template("CMR"), template("CMR", true, DocumentFormat.Typst)];
  assert.equal((await files({ kind: "template" }, text))?.pages, 2);
  assert.equal((await files({ kind: "template" }, typst))?.pages, undefined);
  await files({ kind: "xml" });
  await files({ kind: "original" }, undefined, issued);
  await files({ kind: "xml" }, undefined, issued);
  assert.deepEqual(calls.map(call => call.command), ["einvoicing_render_document", "einvoicing_render_document", "einvoicing_render_document",
    "einvoicing_preview_outgoing", "einvoicing_get_issued", "einvoicing_get_issued"]);
  const standard = (document: number) => ({ profileName: "global", recordId: record.invoice.record_id, layout: { Standard: { document, language: 2 } } });
  assert.deepEqual(calls[0].args, standard(2));
  assert.deepEqual(calls[1].args.layout, { Template: text });
  assert.deepEqual(calls[3].args, standard(1));
  assert.equal(calls[4].args.issueId, "7");
  for (const { command } of calls) assert.ok(isReadCommand(command), command);
  assert.ok(isReadCommand("einvoicing_list_record_invoices"));
});

test("a warning of the template stands above its PDF, never above the XML", () => {
  const { FilePreview } = loadSource("modules/einvoicing/outgoing/FilePreview") as typeof import("../outgoing/FilePreview");
  const files = { pdf: new TextEncoder().encode("%PDF-1.7"), xml: "<Invoice/>", pdfUnavailable: "", xmlUnavailable: "", warnings: ["Chýba objednávka"] };
  const html = (kind: "pdf" | "xml") => renderToStaticMarkup(createElement(FilePreview, { files, kind, onDownload() {} }));
  assert.ok(html("pdf").includes("Chýba objednávka") && html("pdf").includes("bg-warning-surface"));
  assert.ok(!html("xml").includes("Chýba objednávka"));
});

test("only an open invoice with the right to issue has the final step", () => {
  // Menu items need their menu, but its content is drawn only in a browser.
  const items = (from: RecordInvoice, mayIssue: boolean) => {
    const found: string[] = [];
    const visit = (node: ReactNode): void => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (typeof node === "string") { found.push(node); return; }
      if (node && typeof node === "object" && "props" in node) visit((node.props as { children?: ReactNode }).children);
    };
    visit(InvoiceItems({ record: from, mayIssue, onPick() {} }));
    return found;
  };
  const [issue, denied] = labels("record-docs-issue", "printed-no-right-issue");
  assert.ok(items(record, true).includes(issue) && !items(record, true).includes(denied));
  assert.ok(!items(record, false).includes(issue) && items(record, false).includes(denied));
  assert.ok(!items(issued, true).includes(issue) && !items(issued, false).includes(denied));
});

test("the toolbar menu and the side panel offer the same actions of an invoice", () => {
  type Node = { props: { children?: ReactNode; onSelect?: () => void; onClick?: () => void } };
  for (const from of [record, issued]) for (const mayIssue of [true, false]) {
    // Runs every item of the menu and every button of the panel, and collects what was picked.
    const picked = (view: typeof InvoiceItems | typeof InvoiceCard) => {
      const found: string[] = [];
      const visit = (node: ReactNode): void => {
        if (Array.isArray(node)) return node.forEach(visit);
        if (!node || typeof node !== "object" || !("props" in node)) return;
        const { children, onSelect, onClick } = (node as Node).props;
        (onSelect ?? onClick)?.();
        visit(children);
      };
      visit(view({ record: from, mayIssue, disabled: false, onPick: action => found.push(invoiceActionLabel(action)) }));
      return found;
    };
    const expected = invoiceActions(from, mayIssue);
    assert.deepEqual(picked(InvoiceItems), expected.map(invoiceActionLabel));
    assert.deepEqual(picked(InvoiceCard), expected.map(invoiceActionLabel));
    const html = renderToStaticMarkup(createElement(InvoiceCard, { record: from, mayIssue, disabled: false, onPick() {} }));
    for (const action of expected) assert.ok(html.includes(invoiceActionLabel(action)), action.kind);
  }
});

test("a record lists its documents once and offers only the templates that made none", async t => {
  const root = { profile_name: "rok_2027", table_name: "Zakazky", record_id: "9007199254740993" };
  const document = { document_id: "49", state: 1, template_revision_id: "23", data_json: '{"number":"1508"}', source_records: [root] };
  const linked = { ...document, document_id: "51", state: 2, template_revision_id: "24", data_json: "{}",
    source_records: [{ ...root, table_name: "Vozidla", record_id: "3" }, root] };
  const enabled = (id: string, template_name: string, input_table_name: string) => ({ id, template_id: id, format: "text", template_name, input_table_name });
  const calls: [string, unknown][] = [];
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    calls.push([command, args]);
    if (command === "list_documents") return { documents: [document, linked] };
    if (command === "get_record_document") return { document: { document_id: "52", document_revision: 1 } };
    return { templates: [enabled("23", "Objednávka", "zakazky"), enabled("24", "Jazda", "Zakazky"), enabled("25", "Vozidlo", "Vozidla")] };
  });
  const source = { profile: root.profile_name, table: root.table_name, record: root.record_id };
  const own = await recordDocumentsApi.own("rok_2027", source);
  // A document of another record that links this one stays reachable, and its template can still make one here.
  assert.deepEqual(own.documents.map(item => item.label), ["Objednávka · 1508", "Jazda · #51"]);
  assert.deepEqual(own.templates.map(item => item.templateName), ["Jazda"]);
  assert.deepEqual(calls[0], ["list_documents", { profileName: "rok_2027", tableName: "Zakazky", recordId: root.record_id, sourceProfileName: "rok_2027" }]);

  assert.equal(await recordDocumentsApi.open("rok_2027", own.templates[0], source), "52");
  assert.deepEqual(calls.at(-1), ["get_record_document",
    { profileName: "rok_2027", templateName: "Jazda", expectedTemplateRevisionId: "24", recordId: root.record_id }]);

  // The shared invoice prints its templates live. Only the documents already kept of it are listed.
  calls.length = 0;
  const shared = await recordDocumentsApi.own("rok_2027", { profile: "global", table: "einvoices", record: "1" });
  assert.deepEqual(calls.map(([command]) => command), ["list_documents"]);
  assert.deepEqual(shared.templates, []);
});
