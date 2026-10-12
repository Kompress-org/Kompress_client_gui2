export const PERIOD_OPEN = 1;
export const PERIOD_CLOSED = 2;
export const PERIOD_MONTH = 1;
export const PERIOD_YEAR = 2;
export const PERIOD_PARTIAL = 3;
export const OPENING_PROVISIONAL = 1;
export const OPENING_FINAL = 2;
export const CARRY_ISSUE_LEFT_BEHIND = 1;
export const CARRY_ISSUE_USED_TWICE = 2;
export const CARRY_ISSUE_REST_CONFLICT = 3;
export const CARRY_ISSUE_MISSING_TARGET = 4;
export const CARRY_ISSUE_QUANTITY_NOT_CARRIED = 5;
export const CARRY_ISSUE_FIXED_FROM_ZERO = 6;
export const CARRY_ISSUE_MATCHES_NOTHING = 7;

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

/** Which part of which predecessor account one line carries to one account. */
export type CarryForwardAllocation = {
  transfer_id: string;
  line_id: string;
  line_label: string;
  /** Empty for an amount typed on the line. */
  source_account: string;
  source_amount: string;
  share: string;
  target_account: string;
  amount: string;
  denomination_currency: string;
  quantity: string;
};

export type CarryForwardSourceAccount = {
  account: string;
  balance: string;
  converted: string;
  taken: string;
  denomination_currency: string;
  quantity: string;
  taken_quantity: string;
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

export type CarryForwardIssue = {
  kind: number;
  transfer_id: string;
  line_ids: number[];
  account: string;
  amount: string;
  currency: string;
  denomination_currency: string;
  quantity: string;
};

export type CarryForward = {
  target_period_id: string;
  currency: string;
  sources: CarryForwardSource[];
  allocations: CarryForwardAllocation[];
  opening_total: string;
  issues: CarryForwardIssue[];
};

export const CARRY_FORWARD_TRANSFERS = "accounting_carry_forward_transfers";
export const CARRY_FORWARD_LINES = "accounting_carry_forward_lines";
export const CARRY_FORWARD_CONDITIONS = "accounting_carry_forward_conditions";
/** Tables a new year's carry-forward is edited in, in their natural order. */
export const CARRY_FORWARD_TABLES = [CARRY_FORWARD_TRANSFERS, CARRY_FORWARD_LINES, CARRY_FORWARD_CONDITIONS] as const;

/** Exact sum of decimal strings such as allocation amounts. */
export function sumDecimals(values: string[]): string {
  const parsed = values.map((value) => {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
    if (!match) throw new Error(`Not a decimal: ${value}`);
    const fraction = match[3] ?? "";
    return { units: BigInt(`${match[1]}${match[2]}${fraction}`), scale: fraction.length };
  });
  const scale = Math.max(0, ...parsed.map((value) => value.scale));
  const total = parsed.reduce((sum, value) => sum + value.units * 10n ** BigInt(scale - value.scale), 0n);
  const digits = (total < 0n ? -total : total).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(/0+$/, "");
  return `${total < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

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
