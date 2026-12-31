import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { InvoiceTemplate } from "../printed/model";
import type { RecordInvoice } from "./api";

const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");
const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
const { DocumentFormat } = loadSource("modules/einvoicing/printed/model") as typeof import("../printed/model");
const { recordDocumentsApi, StandardDocument } = loadSource("modules/einvoicing/record_documents/api") as typeof import("./api");
const { conditionText, documentKey, documentLabel, invoiceActionKey, invoiceActionLabel, invoiceActions, invoicesApply, invoiceState, ownDocuments, readyDocuments } =
  loadSource("modules/einvoicing/record_documents/model") as typeof import("./model");
const { InvoiceItems } =
  loadSource("modules/einvoicing/record_documents/RecordDocumentsMenu") as typeof import("./RecordDocumentsMenu");
const { InvoiceCard } =
  loadSource("modules/einvoicing/record_documents/RecordInvoicesSection") as typeof import("./RecordInvoicesSection");
const { NoInvoice } = loadSource("modules/einvoicing/record_documents/NoInvoice") as typeof import("./NoInvoice");
const { DropdownMenu, DropdownMenuContent } = loadSource("shared/ui/dropdown-menu") as typeof import("../../../shared/ui/dropdown-menu");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const template = (template_name: string, may_use = true, format: InvoiceTemplate["format"] = DocumentFormat.PlainText): InvoiceTemplate =>
  ({ profile_name: "rok_2027", template_name, template_version_id: "9007199254740997", may_use, format });
const record: RecordInvoice = {
  open: true, issue_id: "0",
  invoice: {
    record_id: "9007199254740995", number: "27101", customer: "Hotel", total: { amount: "45.60", currency: "EUR" }, issue_date: "2027-01-05",
    recipient_participant_id: "", unreadable: false, source_profile: "rok_2027", templates: [template("CMR"), template("Tajná", false)],
  },
};
const issued: RecordInvoice = { ...record, open: false, issue_id: "7" };

test("a draft offers every ready document and an issued invoice its archived file", () => {
  assert.deepEqual(readyDocuments(record).map(documentLabel),
    ["record-docs-invoice", "record-docs-delivery-note", "record-docs-proforma"].map(key => translate(key)));
  assert.deepEqual(readyDocuments(issued).map(documentKey), ["original", "standard:2", "standard:3"]);
  // Only templates the person may read can be picked.
  assert.deepEqual(ownDocuments(record).map(documentLabel), ["CMR"]);
  assert.equal(invoiceState(record), translate("outgoing-draft"));
  assert.equal(invoiceState(issued), translate("outgoing-issued"));
  assert.equal(invoiceState({ open: false, issue_id: "0" }), "");
});

test("a record without an invoice says what it needs", () => {
  assert.equal(conditionText({ column: "Stav", values: ["k"], filled: false }), "Stav = k");
  const html = renderToStaticMarkup(createElement(NoInvoice, { followed: true, conditions: [{ column: "Stav", values: ["k"], filled: false }] }));
  assert.ok(html.includes(translate("record-docs-none")) && html.includes("Stav = k"));
  assert.ok(renderToStaticMarkup(createElement(NoInvoice, { followed: false, conditions: [] })).includes(translate("record-docs-not-followed")));
});

test("printing names the invoice row and the chosen layout, and never writes", async t => {
  const calls: { command: string; args: any }[] = [];
  const pdf = new TextEncoder().encode("%PDF-1.7\nŽilina\n%%EOF\n");
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    calls.push({ command, args });
    return Uint8Array.from([...new TextEncoder().encode('{"pages":2,"pdf_unavailable":""}\n'), ...pdf]).buffer;
  });
  const print = (choice: Parameters<typeof recordDocumentsApi.print>[2], from = record) => recordDocumentsApi.print("global", from, choice, "sk");
  assert.deepEqual(await print({ kind: "standard", document: StandardDocument.DeliveryNote }), { pdf, pages: undefined, unavailable: "" });
  // A text template is made for one page, so its page count is a warning. Typst flows over pages by design.
  const [text, typst] = [template("CMR"), template("CMR", true, DocumentFormat.Typst)];
  assert.equal((await print({ kind: "template", template: text })).pages, 2);
  assert.equal((await print({ kind: "template", template: typst })).pages, undefined);
  await print({ kind: "original" }, issued);
  assert.deepEqual(calls.map(call => call.command),
    ["einvoicing_render_document", "einvoicing_render_document", "einvoicing_render_document", "einvoicing_get_issued"]);
  assert.deepEqual(calls[0].args, { profileName: "global", recordId: record.invoice.record_id, layout: { Standard: { document: 2, language: 2 } } });
  assert.deepEqual(calls[1].args.layout, { Template: text });
  assert.equal(calls[3].args.issueId, "7");
  for (const { command } of calls) assert.ok(isReadCommand(command), command);
  assert.ok(isReadCommand("einvoicing_list_record_invoices"));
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
  const issue = translate("record-docs-issue");
  assert.ok(items(record, true).includes(issue));
  assert.ok(!items(record, false).includes(issue) && !items(issued, true).includes(issue));
  assert.ok(items(issued, true).includes(translate("record-docs-original")));
  assert.ok(items(record, false).includes(translate("record-docs-choose")));
  assert.equal(typeof DropdownMenu, typeof DropdownMenuContent);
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
      visit(view({ record: from, mayIssue, disabled: false, onPick: action => found.push(invoiceActionKey(action)) }));
      return found;
    };
    const expected = invoiceActions(from, mayIssue);
    assert.deepEqual(picked(InvoiceItems), expected.map(invoiceActionKey));
    assert.deepEqual(picked(InvoiceCard), expected.map(invoiceActionKey));
    const html = renderToStaticMarkup(createElement(InvoiceCard, { record: from, mayIssue, disabled: false, onPick() {} }));
    for (const action of expected) assert.ok(html.includes(invoiceActionLabel(action)), invoiceActionKey(action));
  }
  assert.deepEqual(invoiceActions(record, true).map(invoiceActionKey), ["standard:1", "standard:2", "standard:3", "choose", "issue"]);
  assert.deepEqual(invoiceActions(issued, true).map(invoiceActionKey), ["original", "standard:2", "standard:3", "choose"]);
});

test("a table without invoices leaves room for its other documents", () => {
  assert.ok(!invoicesApply({ followed: false }, true));
  assert.ok(invoicesApply({ followed: false }, false));
  assert.ok(invoicesApply({ followed: true }, true));
});
