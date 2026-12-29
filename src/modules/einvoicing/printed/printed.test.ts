import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { PreparedInvoice } from "../api";
import type { InvoiceTemplate } from "./model";

const { InvoiceSuggestion, objection, templateToUse, Way } = loadSource("modules/einvoicing/printed/model") as typeof import("./model");
const { PickWay } = loadSource("modules/einvoicing/printed/PickDialog") as typeof import("./PickDialog");
const { TemplateChoice } = loadSource("modules/einvoicing/printed/TemplateChoice") as typeof import("./TemplateChoice");
const { issueReviewed, onlyPdfConfirmation, PrintedFindings, PrintInvoice } = loadSource("modules/einvoicing/printed/PrintInvoice") as typeof import("./PrintInvoice");
const { DeliveryPdf } = loadSource("modules/einvoicing/printed/DeliveryPdf") as typeof import("./DeliveryPdf");
const { PrintedLine } = loadSource("modules/einvoicing/printed/PrintedInvoices") as typeof import("./PrintedInvoices");
const { einvoicingApi, Severity } = loadSource("modules/einvoicing/api") as typeof import("../api");
const { initialTab } = loadSource("modules/einvoicing/EinvoicingPage") as typeof import("../EinvoicingPage");
const { sendConfirmation } = loadSource("modules/einvoicing/prepared/PreparedInvoices") as typeof import("../prepared/PreparedInvoices");
const { customerOf } = loadSource("modules/einvoicing/prepared/customer") as typeof import("../prepared/customer");
const { emptyChannel, ProviderCapability, ProviderEnvironment } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { invoiceSetup } = loadSource("modules/einvoicing/postman/setup") as typeof import("../postman/setup");
const { translate, initializeLanguage, getLanguage } = loadSource("i18n") as typeof import("../../../i18n");

const template = (template_name: string, may_use = true, profile_name = "rok_2027"): InvoiceTemplate =>
  ({ profile_name, template_name, template_version_id: "9007199254740993", may_use });
const invoice: PreparedInvoice = {
  record_id: "9007199254740993", number: "27101", customer: "Northwind", total: { amount: "1200.50", currency: "EUR" },
  issue_date: "2027-01-05", recipient_participant_id: "0245:1234567890", unreadable: false,
  suggestion: InvoiceSuggestion.SlovakBusiness, templates: [template("Faktúra")], source_profile: "rok_2027",
};
const channel = {
  ...emptyChannel("global"), name: "ipostar", endpoint: "https://ipostar.app/api/v1", capabilities: [ProviderCapability.ParticipantLookup],
  account: { id: "7", environment: ProviderEnvironment.Production, first_document: "", until: "", sent: null, received: null,
    may_lookup_participant: true, may_read_account: false, activated: false },
};
const pick = (props: Partial<ComponentProps<typeof PickWay>> = {}) => renderToStaticMarkup(createElement(PickWay, {
  invoice, channel, maySend: true, mayIssue: true, onPick() {}, openPostman() {}, ...props,
}));
const button = (html: string, key: string) => {
  const found = html.match(/<button.*?<\/button>/gs)?.find(item => item.includes(">" + translate(key) + "<"));
  assert.ok(found, key);
  return { disabled: /\sdisabled=""/.test(found), look: /class="([^"]*)"/.exec(found)?.[1] };
};

test("both ways look the same and the suggestion with its reason stands above them", () => {
  const html = pick();
  const [electronic, pdf] = ["printed-choose-electronic", "printed-choose-pdf"].map(key => button(html, key));
  assert.deepEqual(electronic, pdf);
  assert.ok(!pdf.disabled);
  assert.doesNotMatch(html, /checked|aria-pressed|aria-selected/);
  const reason = html.indexOf(translate("printed-suggests-business"));
  assert.ok(reason > 0 && reason < html.indexOf(translate("printed-electronic-help")));
  assert.ok(html.includes("Northwind · 1200.50 EUR"));
  for (const [suggestion, key] of [[InvoiceSuggestion.SlovakPerson, "printed-suggests-person"], [InvoiceSuggestion.ForeignBuyer, "printed-suggests-foreign"],
    [InvoiceSuggestion.BuyerIncomplete, "printed-suggests-nothing"], [InvoiceSuggestion.Unspecified, "postman-unreadable"]] as const) {
    assert.ok(pick({ invoice: { ...invoice, suggestion } }).includes(translate(key)), key);
  }
});

test("without an account only eFaktúra asks for a postman, and a missing right closes only its own way", () => {
  const html = pick({ channel: undefined });
  assert.ok(html.includes(translate("postman-connect-first")) && html.includes(translate("printed-register-not-asked")));
  assert.ok(button(html, "printed-choose-electronic").disabled && !button(html, "printed-choose-pdf").disabled);
  const sender = pick({ mayIssue: false });
  assert.ok(sender.includes(translate("printed-no-right-issue")) && !sender.includes(translate("printed-no-right-send")));
  assert.ok(!button(sender, "printed-choose-electronic").disabled && button(sender, "printed-choose-pdf").disabled);
  const issuer = pick({ maySend: false, channel: undefined });
  assert.ok(issuer.includes(translate("printed-no-right-send")) && !issuer.includes(translate("postman-connect-first")));
});

test("the customer register answers in the dialog or it says why nobody asked it", () => {
  const reachable = customerOf({ registered: true, receives_invoices: true, access_point: "Postman X" });
  assert.ok(pick({ customer: reachable }).includes(translate("postman-can-receive-via", { name: "Postman X" })));
  const missing = customerOf({ registered: false, receives_invoices: null, access_point: null });
  assert.ok(pick({ customer: missing }).includes(translate("postman-not-registered", { name: "Northwind" })));
  assert.ok(pick().includes(translate("postman-customer-unknown", { name: "Northwind" })));
  assert.ok(pick({ invoice: { ...invoice, recipient_participant_id: "" } }).includes(translate("printed-register-no-address")));
  const sapi = pick({ channel: { ...channel, capabilities: [] } });
  assert.ok(sapi.includes(translate("printed-register-not-asked")) && !button(sapi, "printed-choose-electronic").disabled);
  const sandbox = pick({ channel: { ...channel, account: { ...channel.account, environment: ProviderEnvironment.Sandbox } } });
  assert.ok(sandbox.includes(translate("postman-confirm-send-test")) && !sandbox.includes(translate("printed-electronic-help")));
});

test("only a pick against a suggestion is warned about", () => {
  const { SlovakBusiness, SlovakPerson, ForeignBuyer, BuyerIncomplete, Unspecified } = InvoiceSuggestion;
  assert.equal(objection(Way.OnlyPdf, SlovakBusiness), "printed-against-electronic");
  for (const suggestion of [SlovakPerson, ForeignBuyer]) {
    assert.equal(objection(Way.Electronic, suggestion), "printed-against-pdf");
    assert.equal(objection(Way.OnlyPdf, suggestion), undefined);
  }
  assert.equal(objection(Way.Electronic, SlovakBusiness), undefined);
  for (const way of Object.values(Way)) for (const suggestion of [BuyerIncomplete, Unspecified]) assert.equal(objection(way, suggestion), undefined);
});

test("one template is used and named, several wait for the person, none says where to attach one", () => {
  const [first, second, closed] = [template("Faktúra"), template("Faktúra do EÚ"), template("Tajná", false)];
  assert.equal(templateToUse([first, closed]), first);
  assert.equal(templateToUse([first, second]), undefined);
  assert.equal(templateToUse([first, second], { ...second }), second);
  // A newer version of the template has to be picked and checked again.
  assert.equal(templateToUse([first, second], { ...second, template_version_id: "2" }), undefined);
  assert.equal(templateToUse([closed], closed), undefined);
  const choice = (templates: InvoiceTemplate[], openTemplates?: () => void) => renderToStaticMarkup(createElement(TemplateChoice, {
    templates, year: "rok_2027", onChoose() {}, openTemplates, chosen: templateToUse(templates),
  }));
  const one = choice([first, closed]);
  assert.ok(one.includes("Faktúra") && one.includes(translate("printed-template-blocked", { name: "Tajná" })));
  assert.doesNotMatch(one, /<select/);
  assert.match(choice([first, second]), /<option value="" disabled="" selected="">/);
  assert.ok(choice([first, template("Faktúra", true, "rok_2028")]).includes("rok_2028 · Faktúra"));
  const none = choice([], () => {});
  assert.ok(none.includes(translate("printed-no-template-year", { year: "rok_2027" })) && none.includes(translate("printed-open-templates")));
  assert.ok(!choice([]).includes(translate("printed-open-templates")));
});

test("only PDF says what cannot be undone and that it goes against the suggestion", () => {
  const text = (suggestion: PreparedInvoice["suggestion"]) => renderToStaticMarkup(onlyPdfConfirmation({ ...invoice, suggestion }).description);
  const request = onlyPdfConfirmation(invoice);
  assert.equal(request.title, translate("printed-confirm", { number: "27101" }));
  assert.equal(request.confirmLabel, translate("printed-issue-only"));
  for (const suggestion of [InvoiceSuggestion.SlovakBusiness, InvoiceSuggestion.ForeignBuyer]) {
    assert.ok(text(suggestion).includes(translate("printed-confirm-help")) && text(suggestion).includes("Northwind · 1200.50 EUR"));
  }
  assert.ok(text(InvoiceSuggestion.SlovakBusiness).includes(translate("printed-against-electronic")));
  assert.ok(!text(InvoiceSuggestion.ForeignBuyer).includes(translate("printed-against-electronic")));
  const sent = (sandbox: boolean, name?: string) => renderToStaticMarkup(sendConfirmation(invoice, sandbox, name).description);
  assert.ok(sent(false, "Faktúra").includes(translate("printed-send-template", { name: "Faktúra" })));
  assert.ok(sent(false).includes(translate("printed-send-no-template")));
  assert.ok(!sent(true, "Faktúra").includes(translate("printed-send-template", { name: "Faktúra" })));
});

test("Send and Only PDF repeat the reviewed VAT warnings in the final confirmation", () => {
  const parties = [{ name: "Northwind", vat: "SK1234567890" }, { name: "Southwind", vat: "SK0987654321" }];
  const issues = parties.map((party, index) => ({ severity: Severity.Warning,
    path: `cac:Accounting${index ? "Customer" : "Supplier"}Party/cac:Party/cac:PartyTaxScheme/cbc:CompanyID`,
    message: translate("server-invoice-confirm-vat", party) }));
  issues.push({ severity: Severity.Warning, path: "cbc:IssueDate", message: "Other invoice warning" });
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  const language = getLanguage();
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  try {
    initializeLanguage("sk");
    for (const request of [sendConfirmation(invoice, false, undefined, issues), onlyPdfConfirmation(invoice, invoice.templates[0], issues)]) {
      const text = renderToStaticMarkup(request.description);
      for (const party of parties) assert.ok(text.includes(translate("server-invoice-confirm-vat", party)));
      assert.ok(text.includes("Northwind"));
      assert.ok(!text.includes("Other invoice warning"));
    }
  } finally {
    initializeLanguage(language);
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("nothing can be issued before a check and an error keeps it closed", () => {
  const html = renderToStaticMarkup(createElement(PrintInvoice, {
    profile: "global", target: { Record: invoice.record_id }, number: invoice.number, templates: invoice.templates, busy: false,
    run: async () => undefined, openTemplates: undefined, onIssued() {}, onRefused() {},
  }));
  assert.ok(!button(html, "einvoicing-check").disabled && button(html, "printed-issue-only").disabled);
  const findings = (can_issue: boolean) => renderToStaticMarkup(createElement(PrintedFindings, { number: "27101", check: {
    can_issue, revision: { profile_name: "rok_2027", document_id: "5", expected_version_number: 3 },
    issues: [{ severity: can_issue ? 2 : 1, path: "cbc:IssueDate", message: "The issue date is missing" }],
  } }));
  assert.ok(findings(false).includes("The issue date is missing") && findings(false).includes(translate("printed-not-ready")));
  assert.ok(findings(true).includes(translate("printed-ready")) && findings(true).includes(translate("postman-opening-pdf")));
});

test("the shared invoice review confirms the chosen PDF and never rechecks a refused issue by itself", async () => {
  const chosen = invoice.templates[0];
  const confirm = renderToStaticMarkup(onlyPdfConfirmation(invoice, chosen).description);
  assert.ok(confirm.includes(chosen.profile_name) && confirm.includes(chosen.template_name));
  assert.ok(confirm.includes(translate("documents-workspace-pdf-lock")));
  const show = (template?: InvoiceTemplate) => renderToStaticMarkup(createElement(PrintInvoice, {
    profile: "global", target: { Record: invoice.record_id }, number: invoice.number, templates: invoice.templates,
    busy: false, review: { template, onCheck() { assert.fail(); } }, run: async () => assert.fail(),
    openTemplates: undefined, onIssued() { assert.fail(); }, onRefused() { assert.fail(); },
  }));
  assert.ok(button(show(), "einvoicing-check").disabled);
  assert.ok(!button(show(chosen), "einvoicing-check").disabled);
  assert.ok(button(show(chosen), "printed-issue-only").disabled);
  const stale = JSON.stringify({ kind: "grpc", code: 10, i18n_key: "server-document-review-again" });
  let refused = 0;
  await assert.rejects(issueReviewed(async () => { throw stale; }, () => { refused++; }), cause => cause === stale);
  assert.equal(refused, 1);
});

test("changed data issue nothing and lead back to the check", async () => {
  const steps: string[] = [];
  const attempt = (cause: unknown, look = async () => { steps.push("look"); }) =>
    issueReviewed(async () => { throw cause; }, () => steps.push("refused"), look);
  const changed = JSON.stringify({ kind: "grpc", code: 10, i18n_key: "server-document-review-again" });
  await assert.rejects(attempt(changed), cause => cause === changed);
  assert.deepEqual(steps.splice(0), ["refused", "look"]);
  // The person sees why nothing was issued, also when the new check fails.
  await assert.rejects(attempt(changed, async () => { throw new Error("offline"); }), cause => cause === changed);
  steps.length = 0;
  const errors = JSON.stringify({ kind: "grpc", code: 9, i18n_key: "server-printed-errors" });
  await assert.rejects(attempt(errors), cause => cause === errors);
  assert.deepEqual(steps, ["refused"]);
  assert.equal(await issueReviewed(async () => "document", () => assert.fail(), async () => assert.fail()), "document");
});

test("an accepted eFaktúra opens its PDF or lets a person with the right issue it", () => {
  const delivery = { id: "3", number: "27101", status: 1, retried: false, tracking: null, printed: null, templates: invoice.templates };
  const show = (changes: object, mayIssue = true) => renderToStaticMarkup(createElement(DeliveryPdf, {
    profile: "global", delivery: { ...delivery, ...changes } as ComponentProps<typeof DeliveryPdf>["delivery"], mayIssue, openPdf() {}, openTemplates: undefined, reload() {},
  }));
  const printed = { profile_name: "rok_2027", document_id: "5", version_number: 3, template_name: "Faktúra", issued_at: "2027-01-05T10:00:00Z" };
  assert.ok(show({ printed }, false).includes(translate("printed-open")));
  assert.ok(show({}).includes(translate("printed-issue")));
  assert.equal(show({}, false), "");
  for (const status of [2, 3, 4, 5, 6, 7]) assert.equal(show({ status }), "");
  assert.equal(show({ retried: true }), "");
  const line = renderToStaticMarkup(createElement(PrintedLine, { closed: { invoice, document: printed, draft_kinds: [1, 2] }, openPdf() {}, async createDraft() {} }));
  for (const key of ["printed-open", "einvoicing-new-credit", "einvoicing-new-correction"]) assert.ok(line.includes(translate(key)), key);
  assert.doesNotMatch(line, /9007199254740993/);
});

test("IDs of an invoice and its template go back to the server as they came", async t => {
  const transport = loadSource("shared/api/transport") as typeof import("../../../shared/api/transport");
  const calls: [string, unknown][] = [];
  t.mock.method(transport, "invoke", async (command: string, args: unknown) => { calls.push([command, args]); return {}; });
  const target = { Record: invoice.record_id };
  const revision = { profile_name: "rok_2027", document_id: "9007199254740995", expected_version_number: 3 };
  await einvoicingApi.checkPrinted("global", target, invoice.templates[0]);
  await einvoicingApi.issuePrinted("global", target, revision);
  await einvoicingApi.preparedInvoices("global", "0");
  await einvoicingApi.createDraft("global", target, 1, "operation");
  assert.deepEqual(calls, [
    ["einvoicing_check_printed", { profileName: "global", target, template: invoice.templates[0] }],
    ["einvoicing_issue_printed", { profileName: "global", target, revision }],
    ["einvoicing_list_prepared", { profileName: "global", beforeId: "0" }],
    ["einvoicing_create_draft", { profileName: "global", target, kind: 1, operationId: "operation" }],
  ]);
  const { isReadCommand } = loadSource("connection_management/recovery") as typeof import("../../../connection_management/recovery");
  assert.ok(isReadCommand("einvoicing_list_printed") && !isReadCommand("einvoicing_issue_printed"));
});

test("invoices that are only set up open the list without an account", () => {
  const setup = { ...emptyChannel("global"), name: "Slovak eFaktúra", mapping: "Invoice" };
  const former = { ...channel, name: "Former", disabled: true };
  assert.equal(invoiceSetup([former, setup]), setup);
  assert.equal(invoiceSetup([former]), former);
  assert.equal(invoiceSetup([]), undefined);
  assert.equal(initialTab([setup]), "send");
});

test("an empty profile opens Invoice tables even when the last visit was to Digital Postman", () => {
  assert.equal(initialTab([]), "tables");
  assert.equal(initialTab([], "postman"), "tables");
});

test("every text exists in four languages without semicolons and dashes, and every text is used", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const sources = [...readdirSync(new URL(".", import.meta.url)).filter(name => /\.tsx?$/.test(name) && !name.endsWith(".test.ts")).map(name => `./${name}`),
    "../ToSendTab.tsx", "../prepared/PreparedInvoices.tsx"].map(read).join("\n");
  const used = new Set([...sources.matchAll(/"(printed-[a-z-]+)"/g)].map(match => match[1]));
  const [english, ...others] = ["en", "sk", "cs", "hu"].map(language => {
    const text = read(`./locales/${language}.ftl`);
    assert.doesNotMatch(text, /[;—–]/);
    return new Map([...text.matchAll(/^([a-z-]+) = (.+)$/gm)].map(([, key, value]) => [key, (value.match(/\$[a-z]+/g) ?? []).sort()]));
  });
  assert.deepEqual([...english.keys()].sort(), [...used].sort());
  for (const other of others) assert.deepEqual(other, english);
});
