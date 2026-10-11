export const PERIOD_OPEN = 1;
export const PERIOD_CLOSED = 2;
export const PERIOD_MONTH = 1;
export const PERIOD_YEAR = 2;
export const PERIOD_PARTIAL = 3;
export const OPENING_PROVISIONAL = 1;
export const OPENING_FINAL = 2;
export const CARRY_BALANCE = 1;
export const CARRY_MANUAL = 2;
export const CARRY_RESULT = 3;
export const SHARE_FIXED = 2;
export const SHARE_PERCENT = 3;
export const SHARE_REST = 4;
export const STATEMENT_CLASSES = [{ value: 1, code: "A" }, { value: 2, code: "P" }, { value: 3, code: "N" }, { value: 4, code: "V" }] as const;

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
  journal_count: number;
  balanced_journal_count: number;
  unbalanced_journal_count: number;
  calculated_at: string;
};

export type UnbalancedJournal = {
  journal_id: string;
  journal_name: string;
  description: string;
  currency: string;
  total_debit: string;
  total_credit: string;
  balance: string;
  missing_side: number;
  missing_amount: string;
  active_line_count: number;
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
  total_debit: string;
  total_credit: string;
  balance: string;
  active_line_count: number;
  closed: boolean;
  created_at: string;
  accounting_period_id: string;
  period_start: string;
  period_end: string;
};

export type TrialBalanceRow = {
  account: string;
  depth: number;
  is_summary: boolean;
  currency: string;
  opening_debit: string;
  opening_credit: string;
  period_debit: string;
  period_credit: string;
  closing_debit: string;
  closing_credit: string;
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
  opening_balance: string;
  period_debit: string;
  period_credit: string;
  closing_balance: string;
};

export type PeriodDenominationBalance = {
  period_id: string;
  account: string;
  denomination_currency: string;
  opening_quantity: string;
  period_debit_quantity: string;
  period_credit_quantity: string;
  closing_quantity: string;
};

export type CarryForwardInput = {
  account: string;
  balance: string;
  denomination_currency: string;
  quantity: string;
};

export type CarryForwardLine = {
  transfer_id: string;
  value_id: string;
  destination_id: string;
  kind: number;
  source_account: string;
  result_classes: number[];
  manual_amount: string;
  manual_quantity: string;
  share: number;
  share_amount: string;
  target_account: string;
  currency: string;
  amount: string;
  denomination_currency: string;
  quantity: string;
  inputs: CarryForwardInput[];
  stored_at: string;
};

export type LeftBehindBalance = {
  source_account: string;
  currency: string;
  balance: string;
};

export type LeftBehindQuantity = {
  source_account: string;
  denomination_currency: string;
  quantity: string;
};

export type CarryForwardSource = {
  transfer_id: string;
  source_period_id: string;
  source_profile_name: string;
  status: number;
  conversion_rate: string;
  left_behind_balances: LeftBehindBalance[];
  left_behind_quantities: LeftBehindQuantity[];
  accounts_used_twice: string[];
};

export type CarryForwardSplitIssue = {
  value_id: string;
  value: string;
  unassigned: string;
};

export type CarryForward = {
  target_period_id: string;
  currency: string;
  sources: CarryForwardSource[];
  lines: CarryForwardLine[];
  opening_total: string;
  split_issues: CarryForwardSplitIssue[];
};

/** Tables a new year's carry-forward is edited in, in their natural order. */
export const CARRY_FORWARD_TABLES = ["accounting_carry_forward_transfers", "accounting_carry_forward_values", "accounting_carry_forward_destinations"] as const;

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
