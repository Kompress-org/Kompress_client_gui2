import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../test/loadSource.ts";
import type { Obligation, Workspace, Period } from "./singleEntryAccounting";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { SingleEntryEditor } = loadSource("components/modules/SingleEntryEditor.tsx") as typeof import("../components/modules/SingleEntryEditor");
const { SingleEntryOffsetEditor } = loadSource("components/accounting/SingleEntryOffsetEditor.tsx") as typeof import("../components/accounting/SingleEntryOffsetEditor");
const { SingleEntryComparativesEditor } = loadSource("components/accounting/SingleEntryComparativesEditor.tsx") as typeof import("../components/accounting/SingleEntryComparativesEditor");
const { configureDateOrder } = loadSource("lib/temporal.ts") as typeof import("./temporal");
const period: Period = { id: "1", starts_on: "2026-01-01", ends_on: "2026-12-31", state: 1, closed_at: "" };
const obligation: Obligation = { id: "2", revision: "3", kind: 1, classification: 2, document_number: "2025/1", counterparty: "Customer", issued_on: "2025-10-01", due_on: "2026-11-01", description: "Opening loan", currency: "USD", amount: "100", amount_eur: "90", outstanding: "100", outstanding_eur: "90", exchange_rate: "0.9", exchange_rate_evidence: "Opening valuation", allocations: [], source: null, statement_item: 15, opening_period_id: "1" };
const workspace: Workspace = { comparatives: null, settings: { revision: "", allow_reopening: false }, periods: [period], cash_accounts: [], entries: [], obligations: [obligation], register_items: [], register_movements: [], inventory_counts: [] };
const base = { profile: "books", period, workspace, busy: false, onSave: async () => {}, onCancel() {} };

test("opening obligation form shows the original date using the configured order and selected reporting class", () => {
  for (const order of ["year-month-day", "day-month-year"] as const) {
    configureDateOrder(order);
    const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "obligation", obligation } }));
    assert.ok(html.includes(`value="${order === "year-month-day" ? "2025-10-01" : "01-10-2025"}"`));
    assert.match(html, /value="15" selected=""/);
    assert.ok(html.includes("Opening receivable or payable"));
    assert.ok(!html.includes("⟪"));
  }
});

test("settlement offers noncash operations and leaves tax classification to the accountant", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "settle", obligation } }));
  assert.match(html, /value="9">Noncash settlement/);
  assert.ok(html.includes("Choose the categories and amounts yourself"));
  assert.ok(!html.includes("proportional"));
  assert.ok(!html.includes("⟪"));
});

test("offset form exposes separate currency amounts and tax effects for both sides", () => {
  const payable = { ...obligation, id: "4", kind: 2, document_number: "SUPPLIER/2", counterparty: "Supplier", currency: "EUR" };
  const html = renderToStaticMarkup(React.createElement(SingleEntryOffsetEditor, { ...base, obligations: [obligation, payable] }));
  assert.ok(html.includes("Customer · 100 USD"));
  assert.ok(html.includes("Supplier · 100 EUR"));
  assert.equal((html.match(/Debt amount being settled/g) ?? []).length, 2);
  assert.equal((html.match(/Optional tax effect in EUR/g) ?? []).length, 2);
  assert.ok(!html.includes("⟪"));
});

test("bank account form shows the selected reporting category without missing labels", () => {
  const account = { id: "1", name: "Term deposit", kind: 2, currency: "EUR", iban: "", balance: "10000", balance_eur: "10000", statement_item: 15 };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "account", account } }));
  assert.match(html, /value="15" selected=""/);
  assert.ok(html.includes("Financial assets"));
  assert.ok(!html.includes("⟪"));
});

test("journal form offers opening transit and subsequent corrections with translated labels", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "entry" } }));
  assert.match(html, /value="10">Opening money in transit/);
  assert.match(html, /value="11">Adjust money in transit/);
  assert.ok(!html.includes("⟪"));
});

test("comparative editor offers previous profiles and exact EUR values without subtotal inputs", () => {
  const current = { period_id: "1", revision: "2", previous_starts_on: "2025-01-01", previous_ends_on: "2025-12-31", source_reference: "Closed 2025 books", balances: [{ item: 18, amount_eur: "123456789.01", previous_amount_eur: "", form_row: 10 }], omitted: false };
  const html = renderToStaticMarkup(React.createElement(SingleEntryComparativesEditor, { ...base, profiles: ["books", "books-2025"], current }));
  assert.ok(html.includes('value="books-2025"'));
  assert.ok(html.includes('value="123456789.01"'));
  assert.ok(html.includes("Closed 2025 books"));
  assert.ok(html.includes("Load closing figures"));
  assert.ok(!html.includes("Total assets"));
  assert.ok(!html.includes("⟪"));
});

test("omitted comparatives can be saved without entering fictional dates or balances", () => {
  const current = { period_id: "1", revision: "3", previous_starts_on: "", previous_ends_on: "", source_reference: "New business", balances: [], omitted: true };
  const html = renderToStaticMarkup(React.createElement(SingleEntryComparativesEditor, { ...base, profiles: ["books"], current }));
  assert.match(html, /type="checkbox" checked=""/);
  assert.ok(html.includes("No comparative figures for this initial period"));
  assert.ok(html.includes("New business"));
  assert.ok(!html.includes('required=""'));
  assert.ok(!html.includes("Load closing figures"));
  assert.ok(!html.includes("⟪"));
});

test("all single-entry labels exist, parse and format in every supported locale", () => {
  const languages = ["en", "sk", "cs", "hu"];
  let keys: string[] = [];
  for (const language of languages) {
    const source = readFileSync(new URL(`../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
    const lines = source.split("\n").filter(line => line.startsWith("single-entry-"));
    const current = lines.map(line => line.split(" = ")[0]);
    if (!keys.length) keys = current;
    assert.deepEqual(current, keys);
    const bundle = new FluentBundle(language);
    assert.deepEqual(bundle.addResource(new FluentResource(lines.join("\n"))), []);
    for (const key of keys) {
      const value = bundle.getMessage(key)?.value;
      assert.ok(value, `${language}: ${key}`);
      const errors: Error[] = [];
      assert.ok(bundle.formatPattern(value, undefined, errors));
      assert.deepEqual(errors, []);
    }
  }
});
