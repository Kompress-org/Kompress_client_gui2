import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { PreparedInvoice } from "../api";

const { InvoiceLine } = loadSource("modules/einvoicing/outgoing/OutgoingInvoices") as typeof import("../outgoing/OutgoingInvoices");
const { matchingInvoices } = loadSource("modules/einvoicing/prepared/PreparedInvoices") as typeof import("./PreparedInvoices");
const { CheckFindings } = loadSource("modules/einvoicing/CheckFindings") as typeof import("../CheckFindings");
const { translate } = loadSource("i18n") as typeof import("../../../i18n");
const { formatTemporal } = loadSource("shared/temporal/temporal") as typeof import("../../../shared/temporal/temporal");

const invoice: PreparedInvoice = {
  record_id: "9007199254740993", number: "27101", customer: "Northwind", total: { amount: "1200.50", currency: "EUR" },
  issue_date: "2027-01-05", recipient_participant_id: "0245:1234567890", unreadable: false,
  templates: [], source_profile: "",
};
const line = (open = false, row = invoice) => renderToStaticMarkup(createElement(InvoiceLine, {
  invoice: row, open, onChoose() {}, children: "Review files",
}));

test("a draft shows separate issue and send states without a customer lookup", () => {
  const html = line();
  for (const text of ["27101", "Northwind", "1200.50 EUR", formatTemporal("2027-01-05"),
    translate("outgoing-draft"), translate("outgoing-unmarked")]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /9007199254740993|Review files|0245:1234567890/);
  assert.match(line(true), /aria-expanded="true".*Review files/s);
  assert.ok(line(true, { ...invoice, unreadable: true }).includes(translate("postman-unreadable")));
});

test("a finding names the problem and keeps its XML path under Advanced", () => {
  const html = renderToStaticMarkup(createElement(CheckFindings, { check: { problems: [
    { severity: 1, path: "cac:AccountingCustomerParty/cac:Party/cbc:EndpointID", message: "Northwind has no address" },
  ] } }));
  const advanced = html.indexOf(translate("postman-advanced"));
  assert.ok(html.indexOf("Northwind has no address") < advanced && html.indexOf("cbc:EndpointID") > advanced);
  assert.match(html, /aria-expanded="false"/);
});

test("the search finds an invoice by its number, customer or year, never by its hidden ID", () => {
  const rows = [invoice, { ...invoice, record_id: "27101", number: "1001", customer: "Central", source_profile: "rok_2028" }];
  assert.deepEqual(matchingInvoices(rows, " 27101 "), [invoice]);
  assert.deepEqual(matchingInvoices(rows, "CENTRAL"), [rows[1]]);
  assert.deepEqual(matchingInvoices(rows, "2028"), [rows[1]]);
  assert.deepEqual(matchingInvoices(rows, ""), rows);
});
