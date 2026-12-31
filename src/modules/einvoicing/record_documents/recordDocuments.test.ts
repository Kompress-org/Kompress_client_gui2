import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Language } from "../../../i18n";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { InvoiceTemplate } from "../printed/model";
import type { DocumentChoice, PrintChoice, RecordInvoice, RecordInvoices } from "./api";

const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");
const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
const { DocumentFormat } = loadSource("modules/einvoicing/printed/model") as typeof import("../printed/model");
const { recordDocumentsApi, StandardDocument } = loadSource("modules/einvoicing/record_documents/api") as typeof import("./api");
const { conditionText, documentFilePrefix, invoiceActionLabel, invoiceActions, invoiceState, issueChoices, languageNames, startLanguage } =
  loadSource("modules/einvoicing/record_documents/model") as typeof import("./model");
const { templateLabel } = loadSource("modules/einvoicing/printed/TemplateChoice") as typeof import("../printed/TemplateChoice");
const { IssueChoice } = loadSource("modules/einvoicing/record_documents/DocumentPicker") as typeof import("./DocumentPicker");
const { InvoiceItems } =
  loadSource("modules/einvoicing/record_documents/RecordDocumentsMenu") as typeof import("./RecordDocumentsMenu");
const { InvoiceCard } =
  loadSource("modules/einvoicing/record_documents/RecordDocumentsSection") as typeof import("./RecordDocumentsSection");
const { NoInvoice } = loadSource("modules/einvoicing/record_documents/NoInvoice") as typeof import("./NoInvoice");
const i18n = loadSource("i18n") as typeof import("../../../i18n");
const { translate } = i18n;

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
const labels = (...keys: string[]) => keys.map(key => translate(key));
const actionLabels = (from: RecordInvoice, mayIssue: boolean) => invoiceActions(from, mayIssue).map(action => invoiceActionLabel(action, from.invoice.templates));
const standardInvoice = { kind: "standard", document: StandardDocument.Invoice } as const;

test("a draft offers every document, an issued invoice its archived files and one at a provider only prints", () => {
  const names = (from: RecordInvoice) => actionLabels(from, false);
  const [cmr, xml] = [templateLabel(template("CMR"), false), translate("outgoing-preview-xml")];
  const documents = (first: string) => [...labels(first, "record-docs-delivery-note", "record-docs-proforma"), cmr];
  assert.deepEqual(names(record), [...documents("record-docs-invoice"), xml]);
  assert.deepEqual(names(issued), [...documents("record-docs-original"), xml]);
  assert.deepEqual(names({ ...record, open: false }), documents("record-docs-invoice"));
  assert.equal(invoiceState(record), translate("outgoing-draft"));
  assert.equal(invoiceState(issued), translate("outgoing-issued"));
  assert.equal(invoiceState({ open: false, issue_id: "0" }), "");
  assert.equal(documentFilePrefix({ kind: "standard", document: StandardDocument.DeliveryNote }), "delivery-note");
  assert.equal(documentFilePrefix({ kind: "template", template: template("CMR") }), "CMR");
});

test("every usable template stands in the list by its own name beside the standard documents", () => {
  const offered = (templates: InvoiceTemplate[]) => actionLabels({ ...record, open: false, invoice: { ...record.invoice, templates } }, false);
  const standard = labels("record-docs-invoice", "record-docs-delivery-note", "record-docs-proforma");
  assert.deepEqual(offered([]), standard);
  const [cmr, typst] = [template("CMR"), template("CMR", true, DocumentFormat.Typst)];
  // One of the person's own neither hides the standard ones nor takes their place.
  assert.deepEqual(offered([cmr]), [...standard, templateLabel(cmr, false)]);
  assert.deepEqual(offered([cmr, typst, template("Tajná", false)]), [...standard, templateLabel(cmr, false), templateLabel(typst, false)]);
  const later = { ...cmr, profile_name: "rok_2028" };
  assert.deepEqual(offered([cmr, later]), [...standard, templateLabel(cmr), templateLabel(later)]);
  // One the person may not use says why instead of missing without a word.
  const html = renderToStaticMarkup(createElement(InvoiceCard, { record, mayIssue: false, disabled: false, onPick() {} }));
  assert.ok(html.includes(translate("printed-template-blocked", { name: templateLabel(template("Tajná", false), false) })));
});

test("at issue every document waits in one list, also the only one, and a standard one says its language", () => {
  const html = (templates: InvoiceTemplate[], chosen?: PrintChoice, language = startLanguage) => renderToStaticMarkup(createElement(IssueChoice, {
    templates, year: "rok_2027", chosen, language, onChoose() {}, onLanguage() {}, openTemplates: undefined,
  }));
  const count = (text: string, tag: string) => text.split(tag).length - 1;
  const [cmr, typst] = [template("CMR"), template("Export", true, DocumentFormat.Typst)];
  for (const templates of [[], [cmr], [cmr, typst]]) {
    assert.deepEqual(issueChoices([...templates, template("Tajná", false)]), [standardInvoice, ...templates.map(item => ({ kind: "template", template: item }))]);
    const waiting = html(templates);
    assert.match(waiting, /<option value="" disabled="" selected="">/);
    for (const label of [translate("record-docs-standard", { name: translate("record-docs-invoice") }), ...templates.map(item => templateLabel(item, false))]) {
      assert.ok(waiting.includes(`>${label}</option>`), label);
    }
    assert.deepEqual([count(waiting, "<select"), count(waiting, "<option")], [1, templates.length + 2]);
  }
  assert.deepEqual(Object.keys(languageNames), ["sk", "cs", "hu", "en"]);
  const standard = html([cmr], standardInvoice);
  assert.ok(standard.includes(translate("record-docs-language")) && standard.includes('<option value="sk" selected="">'));
  assert.ok(html([cmr], standardInvoice, "cs").includes('<option value="cs" selected="">'));
  // A template is written in its own language.
  assert.equal(count(html([cmr], { kind: "template", template: cmr }), "<select"), 1);
});

test("neither the only template nor the language of the program decides what a window prints", t => {
  const dialog = loadSource("shared/ui/dialog") as typeof import("../../../shared/ui/dialog");
  for (const part of ["Dialog", "DialogContent", "DialogHeader", "DialogTitle", "DialogDescription"] as const) {
    t.mock.method(dialog, part, ({ children }: { children?: ReactNode }) => createElement("div", {}, children));
  }
  const { DocumentWindow } = loadSource("modules/einvoicing/record_documents/DocumentWindow") as typeof import("./DocumentWindow");
  const { IssueInvoice } = loadSource("modules/einvoicing/record_documents/IssueInvoice") as typeof import("./IssueInvoice");
  const props = { profile: "global", record, openTemplates: undefined, onOpenInvoice() {}, onClose() {} };
  const page = Object.getOwnPropertyDescriptor(globalThis, "document");
  const language = i18n.getLanguage();
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  try {
    for (const locale of ["hu", "en"]) {
      i18n.initializeLanguage(locale);
      const issue = renderToStaticMarkup(createElement(IssueInvoice, { ...props, openedFrom: "Zakazky", onIssued() {} }));
      assert.match(issue, /<option value="" disabled="" selected="">/, "the only usable template still waits");
      const shown = (choice: DocumentChoice) => renderToStaticMarkup(createElement(DocumentWindow, { ...props, choice }));
      const note = shown({ kind: "standard", document: StandardDocument.DeliveryNote });
      assert.ok(note.includes(translate("record-docs-language")) && note.includes('<option value="sk" selected="">'), locale);
      assert.ok(!shown({ kind: "template", template: template("CMR") }).includes("<select"));
    }
  } finally {
    i18n.initializeLanguage(language);
    if (page) Object.defineProperty(globalThis, "document", page);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("the texts of the record documents stand in four languages without semicolons and dashes", () => {
  const read = (locale: string) => {
    const text = readFileSync(new URL(`./locales/${locale}.ftl`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /[;—–]/, locale);
    return [...text.matchAll(/^([a-z-]+) = (.+)$/gm)].map(([, key, value]) => [key, value.match(/\$[a-z]+/g) ?? []]);
  };
  const english = read("en");
  for (const locale of ["sk", "cs", "hu"]) assert.deepEqual(read(locale), english, locale);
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
  const files = (choice: DocumentChoice, from = record, language: Language = "sk") => recordDocumentsApi.files("global", from, choice, language);
  assert.deepEqual(await files({ kind: "standard", document: StandardDocument.DeliveryNote }),
    { pdf, xml: "", pages: undefined, pdfUnavailable: "", xmlUnavailable: "", warnings: ["Chýba objednávka"] });
  // A text template is made for one page, so its page count is a warning. Typst flows over pages by design.
  const [text, typst] = [template("CMR"), template("CMR", true, DocumentFormat.Typst)];
  assert.equal((await files({ kind: "template", template: text })).pages, 2);
  assert.equal((await files({ kind: "template", template: typst })).pages, undefined);
  await files({ kind: "xml" });
  await files({ kind: "original" }, issued);
  await files({ kind: "xml" }, issued);
  assert.deepEqual(calls.map(call => call.command), ["einvoicing_render_document", "einvoicing_render_document", "einvoicing_render_document",
    "einvoicing_preview_outgoing", "einvoicing_get_issued", "einvoicing_get_issued"]);
  const standard = (document: number, language = 2) => ({ profileName: "global", recordId: record.invoice.record_id, layout: { Standard: { document, language } } });
  assert.deepEqual(calls[0].args, standard(2));
  assert.deepEqual(calls[1].args.layout, { Template: text });
  assert.deepEqual(calls[3].args, standard(1));
  assert.equal(calls[4].args.issueId, "7");
  // The picked language goes to the server as it is.
  for (const [language, number] of [["en", 1], ["sk", 2], ["cs", 3], ["hu", 4]] as const) {
    await files(standardInvoice, record, language);
    assert.deepEqual(calls.at(-1)?.args, standard(1, number), language);
  }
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
      visit(view({ record: from, mayIssue, disabled: false, onPick: action => found.push(invoiceActionLabel(action, from.invoice.templates)) }));
      return found;
    };
    const expected = actionLabels(from, mayIssue);
    assert.deepEqual(picked(InvoiceItems), expected);
    assert.deepEqual(picked(InvoiceCard), expected);
    const html = renderToStaticMarkup(createElement(InvoiceCard, { record: from, mayIssue, disabled: false, onPick() {} }));
    for (const label of expected) assert.ok(html.includes(label), label);
  }
});

test("a record lists its documents once and offers only the templates that made none", async t => {
  const root = { profile_name: "rok_2027", table_name: "Zakazky", record_id: "9007199254740993" };
  const document = { document_id: "49", state: 1, template_version_id: "23", data_json: '{"number":"1508"}', source_records: [root] };
  const linked = { ...document, document_id: "51", state: 2, template_version_id: "24", data_json: "{}",
    source_records: [{ ...root, table_name: "Vozidla", record_id: "3" }, root] };
  const enabled = (id: string, template_name: string, input_table_name: string) => ({ id, template_id: id, format: "text", template_name, input_table_name });
  const calls: [string, unknown][] = [];
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => {
    calls.push([command, args]);
    if (command === "list_documents") return { documents: [document, linked] };
    if (command === "get_record_document") return { document: { document_id: "52", version_number: 1 } };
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
    { profileName: "rok_2027", templateName: "Jazda", expectedTemplateVersionId: "24", recordId: root.record_id }]);

  // The shared invoice prints its templates live. Only the documents already kept of it are listed.
  calls.length = 0;
  const shared = await recordDocumentsApi.own("rok_2027", { profile: "global", table: "einvoices", record: "1" });
  assert.deepEqual(calls.map(([command]) => command), ["list_documents"]);
  assert.deepEqual(shared.templates, []);
});
