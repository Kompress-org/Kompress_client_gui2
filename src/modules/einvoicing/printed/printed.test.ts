import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { PreparedInvoice } from "../api";
import type { InvoiceTemplate } from "./model";

const { DocumentFormat, templateToUse } = loadSource("modules/einvoicing/printed/model") as typeof import("./model");
const { TemplateChoice, templateLabel } = loadSource("modules/einvoicing/printed/TemplateChoice") as typeof import("./TemplateChoice");
const { PrintedLine } = loadSource("modules/einvoicing/printed/PrintedInvoices") as typeof import("./PrintedInvoices");
const { initialTab } = loadSource("modules/einvoicing/EinvoicingPage") as typeof import("../EinvoicingPage");
const { emptyChannel, ProviderEnvironment } = loadSource("modules/einvoicing/postman/model") as typeof import("../postman/model");
const { invoiceSetup } = loadSource("modules/einvoicing/postman/setup") as typeof import("../postman/setup");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");

const template = (template_name: string, may_use = true, profile_name = "rok_2027"): InvoiceTemplate =>
  ({ profile_name, template_name, template_revision_id: "9007199254740993", may_use, format: DocumentFormat.PlainText });
const invoice: PreparedInvoice = {
  record_id: "9007199254740993", number: "27101", customer: "Northwind", total: { amount: "1200.50", currency: "EUR" },
  issue_date: "2027-01-05", recipient_participant_id: "0245:1234567890", unreadable: false,
  templates: [template("Faktúra")], source_profile: "rok_2027",
};
const channel = {
  ...emptyChannel("global"), name: "ipostar", endpoint: "https://ipostar.app/api/v1",
  account: { id: "7", environment: ProviderEnvironment.Production, first_document: "", until: "", sent: null, received: null,
    may_read_account: false, activated: false },
};
test("one template is used and named, several wait for the person, none says where to attach one", () => {
  const [first, second, closed] = [template("Faktúra"), template("Faktúra do EÚ"), template("Tajná", false)];
  assert.equal(templateToUse([first, closed]), first);
  assert.equal(templateToUse([first, second]), undefined);
  assert.equal(templateToUse([first, second], { ...second }), second);
  // A newer revision of the template has to be picked and checked again.
  assert.equal(templateToUse([first, second], { ...second, template_revision_id: "2" }), undefined);
  assert.equal(templateToUse([closed], closed), undefined);
  const choice = (templates: InvoiceTemplate[], openTemplates?: () => void) => renderToStaticMarkup(createElement(TemplateChoice, {
    templates, year: "rok_2027", onChoose() {}, openTemplates, chosen: templateToUse(templates),
  }));
  const one = choice([first, closed]);
  assert.ok(one.includes("Faktúra") && one.includes(translate("printed-template-blocked", { name: templateLabel(closed, false) })));
  assert.doesNotMatch(one, /<select/);
  assert.match(choice([first, second]), /<option value="" disabled="" selected="">/);
  assert.ok(choice([first, template("Faktúra", true, "rok_2028")]).includes("rok_2028 · Faktúra"));
  const none = choice([], () => {});
  assert.ok(none.includes(translate("printed-no-template-year", { year: "rok_2027" })) && none.includes(translate("printed-open-templates")));
  assert.ok(!choice([]).includes(translate("printed-open-templates")));
});

test("text and Typst choices share one invoice picker and retain the selected revision", () => {
  const text = template("Domestic");
  const typst = { ...template("Export"), template_revision_id: "72", format: DocumentFormat.Typst };
  const templates = [text, typst];
  assert.equal(templateToUse(templates), undefined);
  assert.equal(templateToUse(templates, typst), typst);
  assert.equal(templateToUse(templates, text), text);
  assert.equal(templateToUse(templates, { ...typst, template_revision_id: "old" }), undefined);
  const html = renderToStaticMarkup(createElement(TemplateChoice, {
    templates, onChoose() {}, openTemplates: undefined, chosen: typst,
  }));
  assert.ok(html.includes("Domestic · " + translate("text-template-title")));
  assert.ok(html.includes("Export · Typst"));
});

test("a previous PDF remains available as a copy with manual correction actions", () => {
  const printed = { profile_name: "rok_2027", document_id: "5", document_revision: 3, template_name: "Faktúra", issued_at: "2027-01-05T10:00:00Z" };
  const line = renderToStaticMarkup(createElement(PrintedLine, { closed: { invoice, document: printed, draft_kinds: [1, 2] }, openPdf() {}, async createDraft() {} }));
  for (const key of ["printed-open", "einvoicing-new-credit", "einvoicing-new-correction"]) assert.ok(line.includes(translate(key)), key);
  assert.doesNotMatch(line, /9007199254740993/);
});

test("invoices that are only set up open the list without an account", () => {
  const setup = { ...emptyChannel("global"), name: "Slovak eFaktúra", mapping: "Invoice" };
  const former = { ...channel, name: "Former", disabled: true };
  assert.equal(invoiceSetup([former, setup]), setup);
  assert.equal(invoiceSetup([former]), former);
  assert.equal(invoiceSetup([]), undefined);
  assert.equal(initialTab([setup]), "outgoing");
});

test("an empty profile opens Invoice tables even when the last visit was to Digital Postman", () => {
  assert.equal(initialTab([]), "tables");
  assert.equal(initialTab([], "postman"), "tables");
});

test("every text exists in four languages without semicolons and dashes, and every text is used", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const sources = [...readdirSync(new URL(".", import.meta.url)).filter(name => /\.tsx?$/.test(name) && !name.endsWith(".test.ts")).map(name => `./${name}`),
    "../record_documents/RecordDocumentsMenu.tsx", "../outgoing/History.tsx"].map(read).join("\n");
  const used = new Set([...sources.matchAll(/"(printed-[a-z-]+)"/g)].map(match => match[1]));
  const [english, ...others] = ["en", "sk", "cs", "hu"].map(language => {
    const text = read(`./locales/${language}.ftl`);
    assert.doesNotMatch(text, /[;—–]/);
    return new Map([...text.matchAll(/^([a-z-]+) = (.+)$/gm)].map(([, key, value]) => [key, (value.match(/\$[a-z]+/g) ?? []).sort()]));
  });
  assert.deepEqual([...english.keys()].sort(), [...used].sort());
  for (const other of others) assert.deepEqual(other, english);
});
