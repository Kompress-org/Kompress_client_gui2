import { PERIOD_OPEN, PERIOD_CLOSED, type AccountingPeriod, type TrialBalance } from "./accounting.ts";
import type { Money } from "./money.ts";

export const ReportBasis = { Posted: 1, BeforeClosing: 2, IncludeOpen: 3 } as const;
export type ReportBasis = typeof ReportBasis[keyof typeof ReportBasis];
export function defaultReportBasis(period?: Pick<AccountingPeriod, "status">): ReportBasis {
  return period?.status === PERIOD_OPEN ? ReportBasis.IncludeOpen : ReportBasis.Posted;
}
export const ClosingKind = { Income: 1, Balance: 2 } as const;
export type ClosingKind = typeof ClosingKind[keyof typeof ClosingKind];
export const StatementClass = { Assets: 1, Liabilities: 2, Expenses: 3, Revenue: 4 } as const;
export type StatementClass = typeof StatementClass[keyof typeof StatementClass];
export const ReportIssue = { UnexpectedSide: 1, Opening: 2, Movement: 3, Closing: 4, OpenPeriod: 5 } as const;
export type ReportIssue = typeof ReportIssue[keyof typeof ReportIssue];
export const SavedPeriodState = { Same: 1, Changed: 2, Removed: 3 } as const;
export type SavedPeriodState = typeof SavedPeriodState[keyof typeof SavedPeriodState];
export type ClosingSelection = { journal_id: string; kind: ClosingKind; closing_account: string };
export type FinancialReportRequest = { profile_name: string; period_id: string; first_period_id: string; basis: ReportBasis; closing_journals: ClosingSelection[] };
export type StatementRow = { account: string; statement_class: StatementClass; amount: Money };
export type FinancialReportBundle = {
  calculation_version: number;
  source: { period: AccountingPeriod; periods: AccountingPeriod[]; currency: string; account_catalogue: string; account_catalogue_id: string; basis: ReportBasis; closing_journals: ClosingSelection[] };
  trial_balance: TrialBalance & { totals: NonNullable<TrialBalance["totals"]> };
  balance_sheet: { rows: StatementRow[]; assets: Money; equity_and_liabilities: Money; untransferred_result: Money; difference: Money };
  profit_and_loss: { rows: StatementRow[]; expenses: Money; revenue: Money; result: Money };
  issues: { kind: ReportIssue; account: string; message: string }[];
};
export type SavedFinancialReport = { id: string; created_at: string; created_by_user_id: string; report: FinancialReportBundle; period_state: SavedPeriodState };
export type FinancialReportSummary = { id: string; period_id: string; period_start: string; period_end: string; created_at: string; created_by_user_id: string; calculation_version: number };
export type FinancialReportPage = { reports: FinancialReportSummary[]; next_before_id: string };

const invalid = () => new Error("Invalid financial report response");
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown): string { if (typeof value !== "string") throw invalid(); return value; }
function list<T>(value: unknown, parse: (item: unknown) => T): T[] { if (!Array.isArray(value)) throw invalid(); return value.map(parse); }
function integer(value: unknown): number { if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw invalid(); return value; }
function domain<T extends number>(value: unknown, values: readonly T[]): T {
  if (typeof value !== "number" || !values.includes(value as T)) throw invalid();
  return value as T;
}
function id(value: unknown, zero = false): string {
  const result = text(value);
  if (!/^\d+$/.test(result) || BigInt(result) > 9223372036854775807n || (!zero && BigInt(result) === 0n)) throw invalid();
  return result;
}
function money(value: unknown): Money {
  const row = object(value), amount = text(row.amount), currency = text(row.currency);
  if (!/^-?\d+(?:\.\d+)?$/.test(amount) || !/^[A-Z]{3}$/.test(currency)) throw invalid();
  return { amount, currency };
}
function period(value: unknown): AccountingPeriod {
  const row = object(value);
  return { id: id(row.id), profile_name: text(row.profile_name), period_start: text(row.period_start), period_end: text(row.period_end), status: domain(row.status, [1, 2]), previous_period_id: id(row.previous_period_id, true), closed_at: text(row.closed_at), closed_by_user_id: text(row.closed_by_user_id), period_type: domain(row.period_type, [1, 2, 3]) };
}
function closingSelection(value: unknown): ClosingSelection {
  const row = object(value);
  return { journal_id: id(row.journal_id), kind: domain(row.kind, Object.values(ClosingKind)), closing_account: text(row.closing_account) };
}
function statementRow(value: unknown): StatementRow {
  const row = object(value);
  return { account: text(row.account), statement_class: domain(row.statement_class, Object.values(StatementClass)), amount: money(row.amount) };
}
function trialAmounts(value: unknown): NonNullable<TrialBalance["totals"]> {
  const row = object(value);
  return { opening_debit: money(row.opening_debit), opening_credit: money(row.opening_credit), period_debit: money(row.period_debit), period_credit: money(row.period_credit), closing_debit: money(row.closing_debit), closing_credit: money(row.closing_credit) };
}

export function parseFinancialReport(value: unknown): FinancialReportBundle {
  const row = object(value), source = object(row.source), trial = object(row.trial_balance), balance = object(row.balance_sheet), profit = object(row.profit_and_loss);
  return {
    calculation_version: integer(row.calculation_version),
    source: { period: period(source.period), periods: list(source.periods, period), currency: text(source.currency), account_catalogue: text(source.account_catalogue), account_catalogue_id: id(source.account_catalogue_id), basis: domain(source.basis, Object.values(ReportBasis)), closing_journals: list(source.closing_journals, closingSelection) },
    trial_balance: { period: period(trial.period), currency: text(trial.currency), totals: trialAmounts(trial.totals), rows: list(trial.rows, (value) => {
      const item = object(value);
      if (typeof item.is_summary !== "boolean") throw invalid();
      return { ...trialAmounts(item), account: text(item.account), depth: integer(item.depth), is_summary: item.is_summary, currency: text(item.currency) };
    }) },
    balance_sheet: { rows: list(balance.rows, statementRow), assets: money(balance.assets), equity_and_liabilities: money(balance.equity_and_liabilities), untransferred_result: money(balance.untransferred_result), difference: money(balance.difference) },
    profit_and_loss: { rows: list(profit.rows, statementRow), expenses: money(profit.expenses), revenue: money(profit.revenue), result: money(profit.result) },
    issues: list(row.issues, (value) => { const item = object(value); return { kind: domain(item.kind, Object.values(ReportIssue)), account: text(item.account), message: text(item.message) }; }),
  };
}

export function parseSavedFinancialReport(value: unknown): SavedFinancialReport {
  const row = object(value);
  return { id: id(row.id), created_at: text(row.created_at), created_by_user_id: text(row.created_by_user_id), period_state: domain(row.period_state, Object.values(SavedPeriodState)), report: parseFinancialReport(row.report) };
}

export function parseFinancialReportPage(value: unknown): FinancialReportPage {
  const row = object(value);
  return { next_before_id: id(row.next_before_id, true), reports: list(row.reports, (value) => {
    const item = object(value);
    return { id: id(item.id), period_id: id(item.period_id), period_start: text(item.period_start), period_end: text(item.period_end), created_at: text(item.created_at), created_by_user_id: text(item.created_by_user_id), calculation_version: integer(item.calculation_version) };
  }) };
}

export function validFinancialRequest(request: FinancialReportRequest): boolean {
  try {
    if (!request.profile_name.trim()) return false;
    id(request.period_id); id(request.first_period_id, true);
    if (request.basis === ReportBasis.Posted || request.basis === ReportBasis.IncludeOpen) return request.closing_journals.length === 0;
    if (request.basis !== ReportBasis.BeforeClosing || !request.closing_journals.length) return false;
    const ids = new Set<string>();
    for (const selection of request.closing_journals) {
      closingSelection(selection);
      const canonicalId = BigInt(selection.journal_id).toString();
      if (ids.has(canonicalId) || !selection.closing_account || /\s|^\/|\/$|\/\//.test(selection.closing_account)) return false;
      ids.add(canonicalId);
    }
    return true;
  } catch { return false; }
}

export function financialRequestKey(request: FinancialReportRequest): string {
  return JSON.stringify({ ...request, closing_journals: [...request.closing_journals].sort((a, b) => a.journal_id.localeCompare(b.journal_id)) });
}

export function isZeroReportAmount(value: Money | null): boolean {
  return /^-?0+(?:\.0+)?$/.test(value?.amount ?? "");
}

export function reportHasActivity(report: FinancialReportBundle): boolean {
  return report.trial_balance.rows.some((row) =>
    [row.opening_debit, row.opening_credit, row.period_debit, row.period_credit, row.closing_debit, row.closing_credit].some((value) => !isZeroReportAmount(value)));
}

export function finalizationBlock(report: FinancialReportBundle): "drafts" | "open" | "issues" | null {
  if (report.source.basis === ReportBasis.IncludeOpen) return "drafts";
  if (!report.source.periods.length || report.source.period.status !== PERIOD_CLOSED || !report.source.period.closed_at
    || report.source.periods.some((period) => period.status !== PERIOD_CLOSED || !period.closed_at)) return "open";
  if (report.issues.some((issue) => issue.kind !== ReportIssue.UnexpectedSide) || !isZeroReportAmount(report.balance_sheet.difference)) return "issues";
  return null;
}
