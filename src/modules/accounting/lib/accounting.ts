import type { Money } from "@/shared/utils/money";
import type { Int64 } from "@/shared/utils/int64";
export const PERIOD_OPEN = 1;
export const PERIOD_CLOSED = 2;
export const PERIOD_MONTH = 1;
export const PERIOD_YEAR = 2;
export const PERIOD_PARTIAL = 3;
export const OPENING_PROVISIONAL = 1;
export const OPENING_FINAL = 2;
export const CARRY_PROBLEM_LEFT_BEHIND = 1;
export const CARRY_PROBLEM_USED_TWICE = 2;
export const CARRY_PROBLEM_REST_CONFLICT = 3;
export const CARRY_PROBLEM_MISSING_TARGET = 4;
export const CARRY_PROBLEM_QUANTITY_NOT_CARRIED = 5;
export const CARRY_PROBLEM_FIXED_FROM_ZERO = 6;
export const CARRY_PROBLEM_MATCHES_NOTHING = 7;
export const CARRY_PROBLEM_UNBALANCED = 8;

export type AccountingPeriod = {
  id: string;
  profile_name: string;
  period_start: string;
  period_end: string;
  status: number;
  previous_period_id: string;
  closed_at: string;
  closed_by_user_id: string;
  period_type: number;
};

export type ProfileApproval = {
  profile_name: string;
  approved: boolean;
  approved_at: string;
  approved_by_user_id: string;
};

export type AccountingStatus = {
  all_journals_balanced: boolean;
  journal_count: Int64;
  balanced_journal_count: Int64;
  unbalanced_journal_count: Int64;
  calculated_at: string;
};

export type UnbalancedJournal = {
  journal_id: string;
  journal_name: string;
  description: string;
  currency: string;
  total_debit: Money | null;
  total_credit: Money | null;
  balance: Money | null;
  missing_side: number;
  missing_amount: Money | null;
  active_line_count: Int64;
  created_at: string;
  accounting_period_id: string;
  period_start: string;
  period_end: string;
};

export type JournalSummary = {
  journal_id: string;
  journal_name: string;
  currency: string;
  description: string;
  total_debit: Money | null;
  total_credit: Money | null;
  balance: Money | null;
  active_line_count: Int64;
  closed: boolean;
  created_at: string;
  accounting_period_id: string;
  period_start: string;
  period_end: string;
  /** Empty for a journal without active lines. */
  first_posting_date: string;
  last_posting_date: string;
};

export type JournalPageStatus = "all" | "open" | "closed" | "unbalanced";
export type JournalPageQuery = {
  profile: string;
  text: string;
  status: JournalPageStatus;
  /** Canonical dates; an empty bound leaves that end open. */
  periodFrom: string;
  periodTo: string;
  account: string;
  newestFirst: boolean;
  pageSize: number;
  pageToken: string;
};

export type TrialBalanceRow = {
  account: string;
  depth: number;
  is_summary: boolean;
  currency: string;
  opening_debit: Money | null;
  opening_credit: Money | null;
  period_debit: Money | null;
  period_credit: Money | null;
  closing_debit: Money | null;
  closing_credit: Money | null;
};

export type TrialBalanceTotals = Omit<TrialBalanceRow, "account" | "depth" | "is_summary" | "currency">;

export type TrialBalance = {
  period?: AccountingPeriod;
  currency: string;
  rows: TrialBalanceRow[];
  totals?: TrialBalanceTotals;
};

export type PeriodBalance = {
  period_id: string;
  account: string;
  currency: string;
  opening_balance: Money | null;
  period_debit: Money | null;
  period_credit: Money | null;
  closing_balance: Money | null;
};

export type PeriodDenominationBalance = {
  period_id: string;
  account: string;
  denomination_currency: string;
  opening_quantity: Money | null;
  period_debit_quantity: Money | null;
  period_credit_quantity: Money | null;
  closing_quantity: Money | null;
};

/** Which part of which predecessor account one line carries to one account. */
export type CarryForwardAllocation = {
  transfer_id: string;
  line_id: string;
  line_label: string;
  /** Empty for an amount typed on the line. */
  source_account: string;
  source_amount: Money | null;
  share: string;
  target_account: string;
  is_counter: boolean;
  amount: Money | null;
  denomination_currency: string;
  quantity: Money | null;
};

export type CarryForwardSourceAccount = {
  account: string;
  balance: Money | null;
  converted: Money | null;
  taken: Money | null;
  denomination_currency: string;
  quantity: Money | null;
  taken_quantity: Money | null;
};

export type CarryForwardSource = {
  transfer_id: string;
  source_period_id: string;
  source_profile_name: string;
  status: number;
  conversion_rate: string;
  stored_at: string;
  accounts: CarryForwardSourceAccount[];
};

export type CarryForwardProblem = {
  kind: number;
  transfer_id: string;
  line_ids: Int64[];
  account: string;
  amount: Money | null;
  denomination_currency: string;
  quantity: Money | null;
};

export type CarryForward = {
  target_period_id: string;
  currency: string;
  sources: CarryForwardSource[];
  allocations: CarryForwardAllocation[];
  opening_total: Money | null;
  problems: CarryForwardProblem[];
};

export const CARRY_FORWARD_TRANSFERS = "carryovers";
export const CARRY_FORWARD_LINES = "carryover_lines";
export const CARRY_FORWARD_CONDITIONS = "carryover_conditions";
/** Tables a new year's carry-forward is edited in, in their natural order. */
export const CARRY_FORWARD_TABLES = [CARRY_FORWARD_TRANSFERS, CARRY_FORWARD_LINES, CARRY_FORWARD_CONDITIONS] as const;

export function periodTypeLabel(type: number): string {
  if (type === PERIOD_MONTH) return "Month";
  if (type === PERIOD_YEAR) return "Year";
  if (type === PERIOD_PARTIAL) return "Partial";
  return "Unknown";
}

export function newestPeriod(periods: AccountingPeriod[]): AccountingPeriod | undefined {
  return [...periods].sort((a, b) => a.period_start.localeCompare(b.period_start) || a.id.localeCompare(b.id)).at(-1);
}

export function canClosePeriod(periods: AccountingPeriod[], period: AccountingPeriod): boolean {
  if (period.status !== PERIOD_OPEN) return false;
  if (!period.previous_period_id || period.previous_period_id === "0") return true;
  return periods.some((candidate) => candidate.id === period.previous_period_id && candidate.status === PERIOD_CLOSED);
}

export function canReopenPeriod(periods: AccountingPeriod[], period: AccountingPeriod, approved: boolean): boolean {
  if (approved || period.status !== PERIOD_CLOSED) return false;
  return !periods.some((candidate) => candidate.period_start > period.period_start && candidate.status === PERIOD_CLOSED);
}

export function validPeriodInput(periodType: number, periodStart: string, periodEnd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart)) return false;
  if (periodType === PERIOD_PARTIAL) return !!periodEnd && periodEnd >= periodStart;
  return (periodType === PERIOD_MONTH || periodType === PERIOD_YEAR) && periodStart.endsWith("-01") && !periodEnd;
}
