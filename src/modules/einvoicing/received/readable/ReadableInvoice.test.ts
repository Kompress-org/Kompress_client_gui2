import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../../shared/test/loadSource.ts";
import { TestDomParser } from "./fixtures/dom.ts";

Object.assign(globalThis, { DOMParser: TestDomParser });
const { ReadableInvoice } = loadSource("modules/einvoicing/received/readable/ReadableInvoice") as typeof import("./ReadableInvoice");
const { readInvoice } = loadSource("modules/einvoicing/received/readable/invoice") as typeof import("./invoice");
const { translate: tr } = loadSource("i18n") as typeof import("../../../../i18n");
const { formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../../shared/temporal/temporal");

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.xml`, import.meta.url), "utf8");
const invoice = fixture("invoice");
const creditNote = fixture("credit_note");
const markup = (xml: string) => renderToStaticMarkup(createElement(ReadableInvoice, { xml }));
/** What a person reads, without the tags. */
const page = (xml: string) => markup(xml).replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const has = (text: string, ...parts: string[]) => { for (const part of parts) assert.ok(text.includes(part), `${part} is missing in ${text}`); };

test("an invoice shows its parties, dates, items, payment and notes", () => {
  const text = page(invoice);
  has(text, `${tr("received-read-invoice")} FA-27-114`);
  has(text, `${tr("received-read-supplier")} Železiarne Test s. r. o. Železiareň U Nás Hlavná 14 81101 Bratislava Slovakia`,
    `${tr("received-read-company-id")} 36123456`, `${tr("received-read-vat-id")} SK2020123456`, `${tr("received-read-tax-id")} 2020123456`,
    `${tr("received-read-address-id")} 0245:2020123456`, "Jana Skúšobná jana@example.test");
  has(text, `${tr("received-read-customer")} Test B Žilina Slovakia`, `${tr("received-read-place")} Krátka 8 Martin`);
  for (const [label, date] of [["issued", "2027-03-01"], ["due", "2027-03-15"], ["tax-date", "2027-02-28"], ["delivered", "2027-02-27"]]) {
    has(text, `${tr("received-read-" + label)} ${formatTemporal(date)}`);
  }
  has(text, tr("received-read-from-to", { from: formatTemporal("2027-02-01"), to: formatTemporal("2027-02-27") }));
  has(text, `${tr("received-read-buyer-reference")} Sklad 4`, `${tr("received-read-order")} OBJ-42`, `${tr("received-read-delivery-note")} DL-7`);
  has(text, "Polica", "Oceľová, 60 cm", `${tr("received-read-supplier-code")} POL-60`, "Šarža L-77", "Farba biela",
    `2 ${tr("received-read-pieces")}`, "200 kg", tr("received-read-per", { quantity: "100", unit: "kg" }), "1 XBX");
  has(text, `${tr("received-read-way")} ${tr("received-read-transfer")}`, `${tr("received-read-account")} SK3112000000198742637541`,
    `${tr("received-read-reference")} 2700114`, `${tr("received-read-bank")} TATRSKBX`);
  has(text, `${tr("received-read-terms")} Do 14 dní.`, "Tovar zostáva majetkom dodávateľa <do úhrady> & zaplatenia.");
  assert.doesNotMatch(text, /2027-0|urn:|⟪/);
});

test("every VAT rate has its own row and the reverse charge says why", () => {
  const text = page(invoice);
  has(text, "23 % 18.00 EUR 4.14 EUR", "19 % 20.00 EUR 3.80 EUR", `0 % · ${tr("received-read-vat-reverse")} § 69 ods. 12 15.00 EUR 0.00 EUR`);
  has(text, [tr("received-read-discount"), "Vernostná zľava", "10 %", "2.00 EUR", `${tr("received-read-vat")} 23 %`].join(" · "));
});

test("amounts are the supplier’s own, written out to the decimals of their currency, also when they do not add up", () => {
  has(page(invoice), "10.0004 EUR", `${tr("received-read-without-vat")} 53.00 EUR ${tr("received-read-vat")} 7.94 EUR ${tr("received-read-with-vat")} 60.94 EUR`,
    `${tr("received-read-prepaid")} 10.94 EUR ${tr("received-read-payable")} 50.00 EUR`);
  // Nothing was charged on top, so nobody has to read it.
  assert.ok(!page(invoice).includes(tr("received-read-charges")));
  const wrong = page(invoice.replace(">50.00<", ">49.9<"));
  has(wrong, `${tr("received-read-payable")} 49.90 EUR`);
  // Nothing is ever rounded, and every currency has its own decimals.
  const written = (amount: string, currency: string) => page(invoice.replace('PayableAmount currencyID="EUR">50.00<', `PayableAmount currencyID="${currency}">${amount}<`));
  for (const [amount, currency, text] of [["49.905", "EUR", "49.905"], ["49", "EUR", "49.00"], ["-7.5", "EUR", "-7.50"], ["1250", "JPY", "1250"], ["1250.0", "JPY", "1250"], ["1.5", "KWD", "1.500"],
    ["1.50000", "EUR", "1.50"], ["12 000", "EUR", "12 000"], ["49.9", "?", "49.9"]]) has(written(amount, currency), `${tr("received-read-payable")} ${text} ${currency}`);
  assert.doesNotMatch(wrong, /50\.00/);
  const total = (xml: string) => readInvoice(xml)!.totals.at(-1);
  assert.deepEqual(total(invoice.replace('PayableAmount currencyID="EUR"', 'PayableAmount currencyID="USD"'))?.amount, { amount: "50.00", currency: "USD" });
  assert.equal(total(invoice.replace('PayableAmount currencyID="EUR"', "PayableAmount"))?.payable, undefined);
});

test("a discount inside the unit price is told beside it", () => {
  const discounted = invoice.replace('<cbc:PriceAmount currencyID="EUR">15.00</cbc:PriceAmount>', `<cbc:PriceAmount currencyID="EUR">15.00</cbc:PriceAmount><cac:AllowanceCharge>
    <cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:Amount currencyID="EUR">5</cbc:Amount><cbc:BaseAmount currencyID="EUR">20</cbc:BaseAmount></cac:AllowanceCharge>`);
  has(page(discounted), `Oceľové tyče ${tr("received-read-price")} 20.00 EUR · ${tr("received-read-discount")} · 5.00 EUR 1 XBX`, "15.00 EUR");
});

test("a way of payment the page has no word for is named by its code", () => {
  has(page(invoice.replace("PaymentMeansCode>58<", "PaymentMeansCode>97<")), `${tr("received-read-way")} ${tr("received-read-set-off")}`);
  has(page(invoice.replace("PaymentMeansCode>58<", "PaymentMeansCode>68<")), `${tr("received-read-way")} ${tr("received-read-way-code", { code: "68" })}`);
  has(page(invoice.replace("PaymentMeansCode>58<", 'PaymentMeansCode name="Online portal">68<')), `${tr("received-read-way")} Online portal`);
});

test("a second VAT total in another currency is shown beside the first", () => {
  const text = page(invoice.replace("<cac:LegalMonetaryTotal>",
    '<cac:TaxTotal><cbc:TaxAmount currencyID="CZK">198.50</cbc:TaxAmount></cac:TaxTotal><cac:LegalMonetaryTotal>'));
  has(text, `${tr("received-read-vat")} 7.94 EUR ${tr("received-read-vat")} 198.50 CZK`);
});

test("a credit note names the original invoice and has its due date in the payment", () => {
  const text = page(creditNote);
  has(text, `${tr("received-read-credit-note")} DB-27-3`, `${tr("received-read-prior")} FA-27-114 · ${formatTemporal("2027-03-01")}`,
    `${tr("received-read-due")} ${formatTemporal("2027-04-16")}`, "Montáž", "1.5 h", `${tr("received-read-payable")} 605.00 CZK`);
});

test("a document issued by the customer says so", () => {
  for (const [xml, code, title] of [[invoice, "389", "received-read-self-billing"], [invoice, "386", "received-read-prepayment"],
    [creditNote, "261", "received-read-self-credit"], [invoice, "326", "received-read-invoice"], [creditNote, "396", "received-read-credit-note"]]) {
    assert.equal(readInvoice(xml.replace(/TypeCode>38[01]</, `TypeCode>${code}<`))?.title, title, code);
  }
});

test("missing optional parts are left out and leave no empty label", () => {
  const text = page(creditNote);
  for (const label of ["received-read-customer", "received-read-place", "received-read-vat-id", "received-read-account", "received-read-notes",
    "received-read-terms", "received-read-price", "received-read-base", "received-read-tax-date"]) assert.ok(!text.includes(tr(label)), label);
  const bare = '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:ID>1</cbc:ID></Invoice>';
  assert.equal(page(bare).trim(), `${tr("received-read-invoice")} 1`);
  for (const xml of [invoice, creditNote, bare]) assert.doesNotMatch(markup(xml), /<(dd|dt|p|dl|ul|section|h3|bdi)[^>]*><\/\1>|undefined|null/);
});

test("broken XML and another kind of document give a plain sentence", () => {
  for (const xml of ["", "not an invoice", invoice.slice(0, 2500), invoice.replace("</cbc:ID>", "</cbc:Id>"), "<html/>",
    invoice.replace("schema:xsd:Invoice-2", "schema:xsd:Order-2")]) {
    assert.equal(page(xml).trim(), tr("received-read-broken"));
  }
});
