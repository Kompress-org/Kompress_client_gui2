import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { FluentBundle, FluentResource } from "@fluent/bundle";
import { ClosingKind, ReportBasis, ReportIssue, SavedPeriodState, defaultReportBasis, finalizationBlock, financialRequestKey, isZeroReportAmount, reportHasActivity, parseFinancialReport, parseFinancialReportPage, parseSavedFinancialReport, validFinancialRequest, type FinancialReportBundle, type FinancialReportRequest } from "./financialReports.ts";
import { accountingLocation, accountingView } from "./accountingWorkspace.ts";
import { configureDateOrder, formatTemporal } from "./temporal.ts";

const period = { id: "9007199254740993", profile_name: "books", period_start: "2026-01-01", period_end: "2026-12-31", status: 2, previous_period_id: "0", closed_at: "2027-01-10T10:00:00Z", closed_by_user_id: "actor", period_type: 2 };
const eur = (amount: string) => ({ amount, currency: "EUR" });
const amounts = { opening_debit: eur("0"), opening_credit: eur("0"), period_debit: eur("100.00000000000000000001"), period_credit: eur("100.00000000000000000001"), closing_debit: eur("100.00000000000000000001"), closing_credit: eur("100.00000000000000000001") };
function report(): FinancialReportBundle {
  return { calculation_version: 2,
    source: { period: { ...period }, periods: [{ ...period }], currency: "EUR", account_catalogue: "My renamed accounts", account_catalogue_id: "9007199254740995", basis: ReportBasis.Posted, closing_journals: [] },
    trial_balance: { period: { ...period }, currency: "EUR", totals: { ...amounts }, rows: [{ ...amounts, account: "cash/001", depth: 2, is_summary: false, currency: "EUR" }] },
    balance_sheet: { rows: [{ account: "cash/001", statement_class: 1, amount: eur("100.00000000000000000001") }], assets: eur("100.00000000000000000001"), equity_and_liabilities: eur("0"), untransferred_result: eur("100.00000000000000000001"), difference: eur("0") },
    profit_and_loss: { rows: [{ account: "sales", statement_class: 4, amount: eur("100.00000000000000000001") }], revenue: eur("100.00000000000000000001"), expenses: eur("0"), result: eur("100.00000000000000000001") }, issues: [],
  };
}
function request(): FinancialReportRequest { return { profile_name: "books", period_id: period.id, first_period_id: "0", basis: ReportBasis.Posted, closing_journals: [] }; }
const closing = { journal_id: "42", kind: ClosingKind.Income, closing_account: "closing/income" };

test("financial responses preserve exact monetary values and 64-bit identities", () => {
  const parsed = parseFinancialReport(report());
  assert.equal(parsed.balance_sheet.assets.amount, "100.00000000000000000001");
  assert.equal(parsed.source.period.id, "9007199254740993");
  assert.equal(parsed.source.account_catalogue_id, "9007199254740995");
  assert.deepEqual(parsed.trial_balance.rows[0].period_credit, amounts.period_credit);
  assert.equal(finalizationBlock(parsed), null);
});

test("ordinary reporting needs no groups, mappings or closing selections", () => {
  assert.equal(validFinancialRequest(request()), true);
  assert.equal(validFinancialRequest({ ...request(), period_id: "" }), false);
  assert.equal(validFinancialRequest({ ...request(), closing_journals: [closing] }), false);
  assert.equal(validFinancialRequest({ ...request(), period_id: "9223372036854775808" }), false);
});

test("technical closing requires explicit unique journals and complete account paths", () => {
  const input = { ...request(), basis: ReportBasis.BeforeClosing };
  assert.equal(validFinancialRequest(input), false);
  assert.equal(validFinancialRequest({ ...input, closing_journals: [closing] }), true);
  for (const closing_account of ["", "   ", "closing//income", "/closing", "closing/"]) {
    assert.equal(validFinancialRequest({ ...input, closing_journals: [{ ...closing, closing_account }] }), false);
  }
  assert.equal(validFinancialRequest({ ...input, closing_journals: [closing, { ...closing, journal_id: "042" }] }), false);
});

test("a changed basis or closing account invalidates the preview, reordering does not", () => {
  const input = { ...request(), basis: ReportBasis.BeforeClosing, closing_journals: [closing, { ...closing, journal_id: "43", kind: ClosingKind.Balance }] };
  assert.equal(financialRequestKey(input), financialRequestKey({ ...input, closing_journals: [...input.closing_journals].reverse() }));
  assert.notEqual(financialRequestKey(input), financialRequestKey(request()));
  assert.notEqual(financialRequestKey(input), financialRequestKey({ ...input, closing_journals: [{ ...closing, closing_account: "closing/other" }] }));
});

test("saving requires every source generation to be closed", () => {
  const input = report();
  input.source.periods.push({ ...period, id: "4", status: 1, closed_at: "" });
  assert.equal(finalizationBlock(input), "open");
  input.source.periods = [];
  assert.equal(finalizationBlock(input), "open");
  input.source.periods = [{ ...period, closed_at: "" }];
  assert.equal(finalizationBlock(input), "open");
});

test("unexpected-side warnings permit saving; reconciliation issues prevent it", () => {
  const input = report();
  input.issues = [{ kind: ReportIssue.UnexpectedSide, account: "cash", message: "Contra balance" }];
  assert.equal(finalizationBlock(input), null);
  for (const kind of [ReportIssue.Opening, ReportIssue.Movement, ReportIssue.Closing, ReportIssue.OpenPeriod]) {
    input.issues = [{ kind, account: "", message: "Review" }];
    assert.equal(finalizationBlock(input), "issues");
  }
});

test("a tiny nonzero difference is never rounded into readiness", () => {
  const input = report();
  input.balance_sheet.difference = eur("0.00000000000000000001");
  assert.equal(finalizationBlock(input), "issues");
  input.balance_sheet.difference = eur("-0.000");
  assert.equal(finalizationBlock(input), null);
});

test("missing outputs and unknown protobuf domain values fail at the boundary", () => {
  assert.throws(() => parseFinancialReport({ ...report(), profit_and_loss: null }));
  assert.throws(() => parseFinancialReport({ ...report(), issues: [{ kind: 99, account: "", message: "future issue" }] }));
  assert.throws(() => parseFinancialReport({ ...report(), source: { ...report().source, basis: 99 } }));
  assert.throws(() => parseFinancialReport({ ...report(), balance_sheet: { ...report().balance_sheet, assets: 100 } }));
  assert.throws(() => parseFinancialReport({ ...report(), profit_and_loss: { ...report().profit_and_loss, rows: [{ account: "x", statement_class: 0, amount: eur("1") }] } }));
});

test("stored reports retain their generation state and immutable historical amounts", () => {
  for (const period_state of Object.values(SavedPeriodState)) {
    const parsed = parseSavedFinancialReport({ id: "9007199254740997", created_at: "2027-01-12T09:00:00Z", created_by_user_id: "actor", period_state, report: report() });
    assert.equal(parsed.period_state, period_state);
    assert.deepEqual(parsed.report.balance_sheet.assets, amounts.closing_debit);
    assert.equal(parsed.id, "9007199254740997");
  }
  assert.throws(() => parseSavedFinancialReport({ id: "3", created_at: "", created_by_user_id: "actor", period_state: 99, report: report() }));
});

test("history supports empty permission-filtered pages with a continuation cursor", () => {
  assert.deepEqual(parseFinancialReportPage({ reports: [], next_before_id: "9007199254740997" }), { reports: [], next_before_id: "9007199254740997" });
  assert.deepEqual(parseFinancialReportPage({ reports: [], next_before_id: "0" }), { reports: [], next_before_id: "0" });
});

test("report navigation returns to financial reports after opening a custom account catalogue", () => {
  assert.equal(accountingView("reports"), "reports");
  const url = new URL(accountingLocation("My & books", period.id, "reports"), "https://local.invalid");
  assert.equal(url.searchParams.get("profile"), "My & books");
  assert.equal(url.searchParams.get("period"), period.id);
  assert.equal(url.searchParams.get("view"), "reports");
});

test("financial report and saved-history dates respect display order without changing source values", () => {
  const input = parseFinancialReport(report());
  try {
    configureDateOrder("day-month-year");
    assert.equal(formatTemporal(input.source.period.period_start), "01-01-2026");
    assert.equal(formatTemporal("2027-01-12T09:00:00Z"), "12-01-2027T09:00:00Z");
    configureDateOrder("year-month-day");
    assert.equal(formatTemporal(input.source.period.period_start), "2026-01-01");
    assert.equal(input.source.period.period_end, "2026-12-31");
  } finally { configureDateOrder("day-month-year"); }
});

test("the financial workflow has complete, valid translations in every supported language", () => {
  const files = ["../components/accounting/FinancialReports.tsx", "../components/accounting/FinancialReportTables.tsx"].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));
  const keys = new Set(files.flatMap((source) => [...source.matchAll(/"(financial-[a-z-]+)"/g)].map((match) => match[1])).filter((key) => !["financial-account-filter", "financial-basis"].includes(key)));
  for (const language of ["en", "sk", "cs", "hu"]) {
    const content = readFileSync(new URL(`../i18n/locales/${language}/main.ftl`, import.meta.url), "utf8");
    const messages = content.split("\n").filter((line) => line.startsWith("financial-")).join("\n");
    const bundle = new FluentBundle(language);
    assert.deepEqual(bundle.addResource(new FluentResource(messages)), []);
    for (const key of keys) {
      const message = bundle.getMessage(key);
      assert.ok(message?.value, `${language}: ${key}`);
      const errors: Error[] = [];
      bundle.formatPattern(message.value, { date: "date", user: "user", table: "table", count: 12 }, errors);
      assert.deepEqual(errors, [], `${language}: ${key}`);
    }
  }
});


test("open-journal previews are explicit, preserve their basis and cannot be finalized", () => {
  const draftRequest = { ...request(), basis: ReportBasis.IncludeOpen };
  assert.equal(validFinancialRequest(draftRequest), true);
  assert.equal(validFinancialRequest({ ...draftRequest, closing_journals: [closing] }), false);
  assert.notEqual(financialRequestKey(draftRequest), financialRequestKey(request()));
  const draftReport = report();
  draftReport.source.basis = ReportBasis.IncludeOpen;
  const parsed = parseFinancialReport(draftReport);
  assert.equal(parsed.source.basis, ReportBasis.IncludeOpen);
  assert.equal(finalizationBlock(parsed), "drafts");
  parsed.source.period.status = 1;
  parsed.balance_sheet.difference = eur("25");
  assert.equal(finalizationBlock(parsed), "drafts");
});


test("normal preview includes open journals for an open period and keeps closed reports posted-only", () => {
  const openRequest = { ...request(), basis: defaultReportBasis({ status: 1 }) };
  assert.equal(openRequest.basis, ReportBasis.IncludeOpen);
  assert.equal(validFinancialRequest(openRequest), true);
  assert.equal(defaultReportBasis({ status: 2 }), ReportBasis.Posted);
  assert.equal(defaultReportBasis(), ReportBasis.Posted);
  const preview = report();
  preview.source.basis = openRequest.basis;
  assert.equal(finalizationBlock(preview), "drafts");
});


test("an empty scope is distinguished from carried balances and activity with zero net results", () => {
  const input = report();
  const zero = { opening_debit: eur("0"), opening_credit: eur("0.00"), period_debit: eur("-0"), period_credit: eur("0"), closing_debit: eur("0"), closing_credit: eur("0") };
  input.trial_balance.rows = [];
  assert.equal(reportHasActivity(input), false);
  input.trial_balance.rows = [{ ...zero, account: "cash", depth: 1, is_summary: false, currency: "EUR" }];
  assert.equal(reportHasActivity(input), false);
  input.trial_balance.rows[0].opening_debit = eur("0.00000000000000000001");
  assert.equal(reportHasActivity(input), true);
  input.trial_balance.rows[0].opening_debit = eur("0");
  input.trial_balance.rows[0].period_debit = eur("100");
  input.trial_balance.rows[0].period_credit = eur("100");
  assert.equal(reportHasActivity(input), true);
});

test("reconciliation highlighting preserves tiny differences and recognizes signed zero", () => {
  for (const amount of ["0", "0.00", "-0.000"]) assert.equal(isZeroReportAmount(eur(amount)), true);
  for (const amount of ["1", "-1", "0.00000000000000000001"]) assert.equal(isZeroReportAmount(eur(amount)), false);
});
