import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../test/loadSource.ts";
import type { Obligation, Workspace, Period, PostingLine } from "./singleEntryAccounting";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { SingleEntryEditor } = loadSource("components/modules/SingleEntryEditor.tsx") as typeof import("../components/modules/SingleEntryEditor");
const { SingleEntryComparativesEditor } = loadSource("components/accounting/SingleEntryComparativesEditor.tsx") as typeof import("../components/accounting/SingleEntryComparativesEditor");
const { configureDateOrder } = loadSource("lib/temporal.ts") as typeof import("./temporal");
const period: Period = { id: "1", starts_on: "2026-01-01", ends_on: "2026-12-31", state: 1, closed_at: "" };
const obligation: Obligation = { id: "2", revision: "3", kind: 1, class_id: "9", document_number: "2025/1", counterparty: "Customer", issued_on: "2025-10-01", due_on: "2026-11-01", description: "Opening loan", currency: "USD", outstanding: "100", outstanding_eur: "90", source: null, statement_item: 15 };
const payable: Obligation = { ...obligation, id: "4", kind: 2, class_id: "10", document_number: "SUPPLIER/2", counterparty: "Supplier", currency: "EUR", statement_item: 0 };
const account = { id: "5", name: "Bank", kind: 2, currency: "EUR", iban: "", balance: "500", balance_eur: "500", statement_item: 0 };
const workspace: Workspace = { comparatives: null, settings: { revision: "", allow_reopening: false }, periods: [period], cash_accounts: [account], postings: [], obligations: [obligation, payable], register_items: [], inventory_counts: [],
  categories: [{ id: "6", name: "Consulting", kind: 1, statement_item: 2, archived: false, revision: "1" }, { id: "7", name: "Bank fees", kind: 2, statement_item: 6, archived: false, revision: "1" },
    { id: "8", name: "Old sales", kind: 1, statement_item: 3, archived: true, revision: "1" }],
  classes: [{ id: "9", name: "Loans provided", book: 2, statement_item: 15, archived: false, revision: "1" }, { id: "10", name: "Trade payables", book: 3, statement_item: 23, archived: false, revision: "1" },
    { id: "11", name: "Old receivables", book: 2, statement_item: 17, archived: true, revision: "1" }, { id: "12", name: "Goods", book: 1, statement_item: 28, archived: false, revision: "1" }],
  revaluation_rules: [{ id: "13", revision: "1", cash_account_id: "", class_id: "9", mode: 2, reason: "", rate_policy: 1, rate_source: "", gain_category_id: "", loss_category_id: "" }] };
const line = (target: number, item_id: string, amount_eur: string, category_id = "") => ({ target, item_id, transfer_reference: "", category_id, amount_eur, amount: "", quantity: "" }) as PostingLine;
const base = { profile: "books", period, workspace, busy: false, onSave: async () => {}, onCancel() {} };

test("existing obligation form shows the original date using the configured order and selected reporting class", () => {
  for (const order of ["year-month-day", "day-month-year"] as const) {
    configureDateOrder(order);
    const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "obligation", obligation } }));
    assert.ok(html.includes(`value="${order === "year-month-day" ? "2025-10-01" : "01-10-2025"}"`));
    assert.match(html, /value="15" selected=""/);
    assert.match(html, /value="9" selected="">Loans provided/);
    assert.ok(!html.includes("Trade payables"), "only classes of the obligation's book are offered");
    assert.ok(!html.includes("Old receivables"), "archived classes are not offered");
    assert.ok(!html.includes("Lines"), "an existing obligation changes only through separate postings");
    assert.ok(!html.includes("⟪"));
  }
});

test("a new obligation can be saved with the posting of its document", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "obligation" } }));
  assert.ok(html.includes("Lines"));
  assert.ok(html.includes("Add line"));
  assert.ok(!html.includes("⟪"));
});

test("an offset is a posting with one line per obligation and shows the foreign amount", () => {
  const editor = { kind: "posting" as const, lines: [line(3, "2", "-90"), line(3, "4", "-90")] };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor }));
  assert.ok(html.includes("2025/1 · Customer · 100 USD"));
  assert.ok(html.includes("SUPPLIER/2 · Supplier · 100 EUR"));
  assert.equal((html.match(/Amount in original currency USD/g) ?? []).length, 1);
  assert.ok(!html.includes("Amount in original currency EUR"));
  assert.ok(html.includes("Exchange-rate evidence"));
  assert.ok(!html.includes("⟪"));
});

test("posting form shows the unclassified money difference and only user posting kinds", () => {
  const editor = { kind: "posting" as const, lines: [line(1, "5", "120"), line(5, "", "100", "6")] };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor }));
  assert.ok(html.includes("Unclassified difference: 20"));
  assert.match(html, /value="6" selected="">Consulting · Income/);
  assert.ok(!html.includes("Old sales"), "archived categories are not offered");
  assert.match(html, /value="2">Opening/);
  assert.ok(!html.includes('value="5">Reversal'));
  assert.ok(!html.includes("Exchange-rate evidence"));
  assert.ok(!html.includes("⟪"));
});

test("an automatically valued obligation takes its closing rate from the rule's source", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "revalue", target: 3, id: "2", label: "2025/1 · USD" } }));
  assert.ok(html.includes("2025/1 · USD"));
  assert.ok(!html.includes("EUR per unit of currency"));
  assert.ok(!html.includes("Exchange-rate evidence"));
  assert.ok(html.includes("rule&#x27;s rate source"));
  assert.ok(!html.includes("⟪"));
});

test("cash revaluation without an automatic rule asks only for the rate; its categories belong to the rule", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "revalue", target: 1, id: "5", label: "Bank · USD" } }));
  assert.ok(html.includes("EUR per unit of currency"));
  assert.ok(html.includes("Exchange-rate evidence"));
  assert.ok(!html.includes("Exchange gain category"));
  assert.ok(!html.includes("⟪"));
});

test("a cash revaluation rule requires a current income category for gains and expense category for losses", () => {
  const rule = { id: "14", revision: "2", cash_account_id: "5", class_id: "", mode: 1 as const, reason: "", rate_policy: 0 as const, rate_source: "", gain_category_id: "6", loss_category_id: "7" };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "rule", rule, cash_account_id: "5", class_id: "", label: "Bank · USD" } }));
  assert.match(html, /value="1" selected="">Manual rate/);
  assert.match(html, /<select class="[^"]*" required=""><option value="" disabled="">Select…<\/option><option value="6" selected="">Consulting/);
  assert.match(html, /<select class="[^"]*" required=""><option value="" disabled="">Select…<\/option><option value="7" selected="">Bank fees/);
  assert.ok(!html.includes("Old sales"));
  assert.ok(!html.includes("Rate source"), "only automatic valuation selects a source");
  assert.ok(!html.includes("⟪"));
});

test("a class rule names no exchange categories and an automatic one selects its rate", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "rule", rule: workspace.revaluation_rules[0], cash_account_id: "", class_id: "9", label: "Loans provided" } }));
  assert.match(html, /value="1" selected="">Published rate/);
  assert.ok(html.includes("Rate source"));
  assert.ok(!html.includes("Exchange gain category"));
  assert.ok(!html.includes("⟪"));
});

test("class form offers only statement lines of its book", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "class", bookClass: workspace.classes[1] } }));
  assert.ok(html.includes('value="Trade payables"'));
  assert.match(html, /value="23" selected="">Payables/);
  assert.match(html, /value="35">/);
  assert.ok(!html.includes('value="17"'), "a payable class feeds no asset line");
  assert.ok(!html.includes("⟪"));
});

test("register item form offers register classes only", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "register" } }));
  assert.ok(html.includes('value="12">Goods'));
  assert.ok(!html.includes("Loans provided"));
  assert.ok(!html.includes("⟪"));
});

test("category form offers only statement lines of the selected kind and outside the tax base", () => {
  const category = { id: "7", name: "Bank fees", kind: 2 as const, statement_item: 6 as const, archived: false, revision: "1" };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "category", category } }));
  assert.ok(html.includes('value="Bank fees"'));
  assert.match(html, /value="6" selected="">Services/);
  assert.ok(html.includes("Outside the tax base"));
  assert.ok(!html.includes(">Goods sales<"), "income lines are not offered for an expense category");
  assert.ok(!html.includes("⟪"));
});

test("bank account form shows the selected reporting category without missing labels", () => {
  const account = { id: "1", name: "Term deposit", kind: 2, currency: "EUR", iban: "", balance: "10000", balance_eur: "10000", statement_item: 15 };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "account", account } }));
  assert.match(html, /value="15" selected=""/);
  assert.ok(html.includes("Financial assets"));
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
