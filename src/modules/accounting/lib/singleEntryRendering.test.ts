import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { CashAccount, FormLine, Obligation, Workspace, Period, PostingLine } from "./singleEntryAccounting";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { SingleEntryEditor } = loadSource("modules/accounting/components/SingleEntryEditor.tsx") as typeof import("../components/SingleEntryEditor");
const { SingleEntryComparativesEditor } = loadSource("modules/accounting/components/SingleEntryComparativesEditor.tsx") as typeof import("../components/SingleEntryComparativesEditor");
const { configureDateOrder } = loadSource("shared/temporal/temporal.ts") as typeof import("../../../shared/temporal/temporal");
const period: Period = { id: "1", starts_on: "2026-01-01", ends_on: "2026-12-31", state: 1, closed_at: "" };
const obligation: Obligation = { id: "2", revision: "3", kind: 1, class_id: "9", document_number: "2025/1", counterparty: "Customer", issued_on: "2025-10-01", due_on: "2026-11-01", description: "Opening loan", currency: "USD", outstanding: { amount: "100", currency: "USD" }, outstanding_accounting: { amount: "90", currency: "EUR" }, source: null, line_id: "15" };
const payable: Obligation = { ...obligation, id: "4", kind: 2, class_id: "10", document_number: "SUPPLIER/2", counterparty: "Supplier", currency: "EUR", outstanding: { amount: "100", currency: "EUR" }, line_id: "" };
const account: CashAccount = { id: "5", name: "Bank", kind: 2, currency: "EUR", iban: "", balance: { amount: "500", currency: "EUR" }, balance_accounting: { amount: "500", currency: "EUR" }, line_id: "19", overdraft_line_id: "" };
const formLine = (id: string, statement: 1 | 2, form_row: number, label: string, section: 0 | 1 | 2 | 3 | 4, parts: string[] = [], archived = false): FormLine =>
  ({ id, revision: "1", statement, form_row, label, section, parts: parts.map(line_id => ({ line_id, subtract: false })), archived });
const formLines = [formLine("1", 1, 1, "Goods sales", 1), formLine("2", 1, 2, "Products and services", 1), formLine("3", 1, 3, "Other taxable income", 1), formLine("6", 1, 6, "Services", 2),
  formLine("15", 2, 3, "Financial assets", 3), formLine("28", 2, 6, "Goods", 3), formLine("17", 2, 8, "Receivables", 3), formLine("19", 2, 11, "Bank balances", 3),
  formLine("22", 2, 15, "Total assets", 0, ["15", "28", "17", "19"]), formLine("23", 2, 17, "Payables", 4), formLine("35", 2, 18, "Loans", 4), formLine("40", 2, 30, "Retired line", 3, [], true)];
const workspace: Workspace = { accounting_currency: "EUR", comparatives: null, settings: { revision: "", allow_reopening: false, transit_line_id: "" }, form_lines: formLines, periods: [period], cash_accounts: [account], postings: [], obligations: [obligation, payable], register_items: [], inventory_counts: [],
  categories: [{ id: "6", name: "Consulting", kind: 1, line_id: "2", archived: false, revision: "1" }, { id: "7", name: "Bank fees", kind: 2, line_id: "6", archived: false, revision: "1" },
    { id: "8", name: "Old sales", kind: 1, line_id: "3", archived: true, revision: "1" }],
  classes: [{ id: "9", name: "Loans provided", book: 2, line_id: "15", archived: false, revision: "1" }, { id: "10", name: "Trade payables", book: 3, line_id: "23", archived: false, revision: "1" },
    { id: "11", name: "Old receivables", book: 2, line_id: "17", archived: true, revision: "1" }, { id: "12", name: "Goods", book: 1, line_id: "28", archived: false, revision: "1" }],
  revaluation_rules: [{ id: "13", revision: "1", cash_account_id: "", class_id: "9", mode: 2, reason: "", rate_policy: 1, rate_source: "", gain_category_id: "", loss_category_id: "" }] };
const line = (target: number, item_id: string, amount_accounting: string, category_id = "") => ({ target, item_id, transfer_reference: "", category_id, amount_accounting: { amount: amount_accounting, currency: "EUR" }, amount: null, quantity: "" }) as PostingLine;
const base = { profile: "books", period, workspace, busy: false, entryBlocked: false, onSave: async () => {}, onCancel() {} };

test("a posting draft keeps Cancel available when permission or the open period is lost", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, entryBlocked: true, editor: { kind: "posting" } }));
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
  assert.match(html, /<button(?![^>]*\sdisabled=)[^>]*>Cancel<\/button>/);
});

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

test("lines are valued in the profile accounting currency", () => {
  const editor = { kind: "posting" as const, lines: [line(3, "2", "-2512"), line(3, "4", "-2512")] };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, workspace: { ...workspace, accounting_currency: "CZK" }, editor }));
  assert.ok(html.includes("Amount in CZK"));
  assert.ok(!html.includes("Amount in EUR"));
  assert.equal((html.match(/Amount in original currency (?:USD|EUR)/g) ?? []).length, 2, "EUR is a foreign currency of a koruna profile");
  assert.ok(!html.includes("⟪"));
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
  const category = { id: "7", name: "Bank fees", kind: 2 as const, line_id: "6", archived: false, revision: "1" };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "category", category } }));
  assert.ok(html.includes('value="Bank fees"'));
  assert.match(html, /value="6" selected="">Services/);
  assert.ok(html.includes("Outside the tax base"));
  assert.ok(!html.includes(">Goods sales<"), "income lines are not offered for an expense category");
  assert.ok(!html.includes("⟪"));
});

test("bank account form shows the selected statement line without missing labels", () => {
  const account = { id: "1", name: "Term deposit", kind: 2, currency: "EUR", iban: "", balance: { amount: "10000", currency: "EUR" }, balance_accounting: { amount: "10000", currency: "EUR" }, line_id: "15", overdraft_line_id: "" };
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "account", account } }));
  assert.match(html, /value="15" selected="">Financial assets/);
  assert.match(html, /<option value="" selected="">Not used<\/option><option value="23">Payables/, "an overdraft line is optional and a liability");
  assert.ok(!html.includes("Total assets"), "totals collect no items");
  assert.ok(!html.includes("Retired line"), "archived lines are not offered");
  assert.ok(!html.includes("⟪"));
});

test("a new bank account starts on the standard bank and overdraft lines of the form", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "account" } }));
  assert.match(html, /value="19" selected="">Bank balances/);
  assert.match(html, /value="35" selected="">Loans/);
  assert.ok(!html.includes("⟪"));
});

test("a total form line adds current lines of its own statement", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "line", line: formLines[8] } }));
  assert.ok(html.includes('value="Total assets"'));
  assert.ok(html.includes('value="15"'));
  assert.match(html, /type="checkbox" checked=""\/>Total of other lines/);
  assert.match(html, /value="15" selected="">3 · Financial assets/);
  assert.equal((html.match(/>Subtract</g) ?? []).length, 4);
  assert.ok(!html.includes("Services"), "lines of the other statement are not offered");
  assert.ok(!html.includes("Retired line"));
  assert.ok(!html.includes(">Section<"), "a total has no section");
  assert.ok(!html.includes("⟪"));
});

test("a detail form line chooses a section of its statement", () => {
  const html = renderToStaticMarkup(React.createElement(SingleEntryEditor, { ...base, editor: { kind: "line", line: formLines[9] } }));
  assert.match(html, /value="4" selected="">Liabilities/);
  assert.match(html, /value="3">Assets/);
  assert.ok(!html.includes(">Expenses<"));
  assert.ok(!html.includes(">Lines of the total<"));
  assert.ok(!html.includes("⟪"));
});

test("comparative editor offers previous profiles and exact EUR values without subtotal inputs", () => {
  const current = { period_id: "1", revision: "2", previous_starts_on: "2025-01-01", previous_ends_on: "2025-12-31", source_reference: "Closed 2025 books", balances: [{ line_id: "19", label: "Bank balances", total: false, amount_accounting: { amount: "123456789.01", currency: "EUR" }, previous_amount_accounting: null, form_row: 11 }], omitted: false };
  const html = renderToStaticMarkup(React.createElement(SingleEntryComparativesEditor, { ...base, lines: formLines, currency: "EUR", profiles: ["books", "books-2025"], current }));
  assert.ok(html.includes('value="books-2025"'));
  assert.ok(html.includes('value="123456789.01"'));
  assert.ok(html.includes("Closed 2025 books"));
  assert.ok(html.includes("Load closing figures"));
  assert.ok(!html.includes("Total assets"));
  assert.ok(html.includes("Bank balances · EUR"));
  assert.ok(html.includes("Loans · EUR"));
  assert.ok(!html.includes("Retired line"));
  assert.ok(!html.includes("Services"), "only the statement of assets and liabilities has comparative balances");
  assert.ok(!html.includes("⟪"));
});

test("omitted comparatives can be saved without entering fictional dates or balances", () => {
  const current = { period_id: "1", revision: "3", previous_starts_on: "", previous_ends_on: "", source_reference: "New business", balances: [], omitted: true };
  const html = renderToStaticMarkup(React.createElement(SingleEntryComparativesEditor, { ...base, lines: formLines, profiles: ["books"], current }));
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
    const source = readFileSync(new URL(`../../../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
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
      assert.ok(bundle.formatPattern(value, { currency: "EUR" }, errors));
      assert.deepEqual(errors, []);
    }
  }
});
