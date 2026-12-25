import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../../shared/test/loadSource.ts";
import type { JournalSummary } from "./accounting";
import type { FinancialReportBundle } from "./financialReports";

const { JournalRow } = loadSource("modules/accounting/components/JournalRow.tsx") as typeof import("../components/JournalRow");
const { TrialBalanceSection } = loadSource("modules/accounting/components/TrialBalanceSection.tsx") as typeof import("../components/TrialBalanceSection");
const eur = (amount: string) => ({ amount, currency: "EUR" });
const journal: JournalSummary = {
  journal_id: "8", journal_name: "INV-008", description: "Consulting", currency: "EUR", closed: false,
  total_debit: eur("123456789012345.00"), total_credit: eur("123456789012344.99"), balance: eur("-0.01"),
  active_line_count: 2, accounting_period_id: "4", created_at: "2026-03-05T12:00:00Z",
  period_start: "2026-01-01", period_end: "2026-12-31", first_posting_date: "2026-03-05", last_posting_date: "2026-03-05",
};

test("selected journal keeps both exact amounts, currencies and an explicit imbalance", () => {
  const html = renderToStaticMarkup(createElement(JournalRow, { journal, selected: true, onSelect() {} }));
  assert.match(html, /<tr[^>]*data-state="selected"/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /tabular-nums whitespace-nowrap/);
  assert.ok(html.includes("Debit 123456789012345.00 EUR"));
  assert.ok(html.includes("Credit 123456789012344.99 EUR"));
  assert.ok(html.includes("Credit is short by 0.01 EUR."));
  assert.match(html, /bg-destructive text-destructive-foreground[^>]*><svg.*Unbalanced/);
});

test("a missing balance requests review without claiming a shortfall", () => {
  const html = renderToStaticMarkup(createElement(JournalRow, { journal: { ...journal, balance: null }, selected: false, onSelect() {} }));
  assert.match(html, /The balance could not be verified/);
  assert.match(html, /Needs review/);
  assert.doesNotMatch(html, /Unbalanced|is short by/);
});

test("the open and closed journal states remain distinguishable without color", () => {
  for (const closed of [true, false]) {
    const balanced = { ...journal, closed, total_credit: journal.total_debit, balance: eur("0.00") };
    const html = renderToStaticMarkup(createElement(JournalRow, { journal: balanced, selected: false, onSelect() {} }));
    assert.doesNotMatch(html, /data-state="selected"|Unbalanced/);
    assert.ok(html.includes(closed ? "Closed" : "Balanced, but still open"));
    assert.equal(html.match(/123456789012345\.00 EUR/g)?.length, 1);
  }
});

test("only the unbalanced trial balance pair gets review icons and its own text and background", () => {
  for (const issue of ["opening", "period", "closing", null] as const) {
    const totals = {
      opening_debit: eur("10.00"), opening_credit: eur("10.00"), period_debit: eur("20.00"),
      period_credit: eur("20.00"), closing_debit: eur("30.00"), closing_credit: eur("30.00"),
    };
    if (issue) totals[`${issue}_credit`] = eur("0.01");
    const html = renderToStaticMarkup(createElement(TrialBalanceSection, {
      totals, rows: [], currency: "EUR", query: "",
      unbalanced: { opening: issue === "opening", period: issue === "period", closing: issue === "closing" },
    }));
    const cells = html.split("<tfoot")[1].match(/<td\b.*?<\/td>/g) ?? [];
    assert.equal(cells.length, 7);
    assert.equal(html.includes("Debit equals credit in every column pair"), !issue);
    for (const [index, cell] of cells.slice(1).entries()) {
      const affected = ["opening", "period", "closing"][Math.floor(index / 2)] === issue;
      assert.equal(cell.includes("bg-destructive-surface text-destructive-surface-foreground"), affected);
      assert.equal(cell.includes('aria-label="Needs review"'), affected);
    }
  }
});

test("a one-cent reconciliation difference highlights just the difference, and zero clears the warning", () => {
  const { FinancialReportTables } = loadSource("modules/accounting/components/FinancialReportTables.tsx") as typeof import("../components/FinancialReportTables");
  const { TooltipProvider } = loadSource("shared/ui/tooltip.tsx") as typeof import("../../../shared/ui/tooltip");
  const period = {
    id: "4", profile_name: "books", period_start: journal.period_start, period_end: journal.period_end,
    status: 1, previous_period_id: "0", closed_at: "", closed_by_user_id: "", period_type: 2,
  };
  const zero = eur("0.00");
  const totals = { opening_debit: zero, opening_credit: zero, period_debit: zero, period_credit: zero, closing_debit: zero, closing_credit: zero };
  for (const difference of ["0.01", "0.00"]) {
    const report: FinancialReportBundle = {
      calculation_version: 2, issues: [],
      source: { period, periods: [period], currency: "EUR", account_catalogue: "Accounts", account_catalogue_id: "5", basis: 1, closing_journals: [] },
      trial_balance: { currency: "EUR", totals, rows: [] },
      balance_sheet: { rows: [], assets: eur(difference), equity_and_liabilities: zero, untransferred_result: zero, difference: eur(difference) },
      profit_and_loss: { rows: [], expenses: zero, revenue: zero, result: zero },
    };
    const html = renderToStaticMarkup(createElement(TooltipProvider, { children: createElement(FinancialReportTables, {
      report, view: "balance", query: "", onViewChange() {}, onQueryChange() {},
    }) }));
    const summary = html.match(/<dl\b.*?<\/dl>/s)?.[0] ?? "";
    assert.ok(summary.includes("Reconciliation difference"));
    assert.equal(summary.match(/bg-destructive-surface/g)?.length ?? 0, difference === "0.01" ? 1 : 0);
    if (difference === "0.01") assert.match(summary, /text-destructive-surface-foreground.*Needs review.*Reconciliation difference.*0\.01 EUR/s);
    else assert.doesNotMatch(summary, /Needs review/);
  }
});
