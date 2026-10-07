export const PERIOD_OPEN = 1;
export const PERIOD_CLOSED = 2;
export const PERIOD_MONTH = 1;
export const PERIOD_YEAR = 2;
export const PERIOD_PARTIAL = 3;
export const OPENING_PROVISIONAL = 1;
export const OPENING_FINAL = 2;
export const CARRY_BALANCE = 1;
export const CARRY_MANUAL = 2;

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
  rule_id: string;
  target_period_id: string;
  kind: number;
  source_account: string;
  manual_amount: string;
  manual_quantity: string;
  target_account: string;
  currency: string;
  amount: string;
  denomination_currency: string;
  quantity: string;
  inputs: CarryForwardInput[];
  created_at: string;
  created_by_user_id: string;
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

export type CarryForward = {
  target_period_id: string;
  source_period_id: string;
  source_profile_name: string;
  currency: string;
  status: number;
  lines: CarryForwardLine[];
  opening_total: string;
  left_behind_balances: LeftBehindBalance[];
  left_behind_quantities: LeftBehindQuantity[];
  accounts_used_twice: string[];
  missing_target_accounts: string[];
};

export type CarryForwardRuleInput = {
  kind: number;
  sourceAccount: string;
  manualAmount: string;
  manualQuantity: string;
  targetAccount: string;
};

export type AccountingTransferResult = {
  table_definition_id: string;
  generated_row_count: number;
};

export type AccountingTransferTable = {
  name: string;
  profile: string;
  canRead: boolean;
  canUpdate: boolean;
};

export function accountingTransferTableNames(profileDetails: unknown, profile: string): string[] {
  const details = profileDetails && typeof profileDetails === "object" ? profileDetails as Record<string, unknown> : {};
  const tables = Array.isArray(details.tables) ? details.tables : [];
  return tables.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return [];
    const table = candidate as Record<string, unknown>;
    const owner = String(table.profile_name ?? table.profileName ?? profile);
    const columns = Array.isArray(table.columns) ? table.columns : [];
    const carries = columns.some((column) => {
      if (!column || typeof column !== "object") return false;
      const value = column as Record<string, unknown>;
      const type = String(value.field_type ?? value.fieldType ?? "").toLowerCase();
      const generatedFrom = String(value.generated_from ?? value.generatedFrom ?? "").toLowerCase();
      return type === "accounting_transfer" || type.startsWith("accounting_transfer_") || generatedFrom === "accounting_transfer";
    });
    return carries && owner === profile && typeof table.name === "string" ? [table.name] : [];
  }).sort((left, right) => left.localeCompare(right));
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
