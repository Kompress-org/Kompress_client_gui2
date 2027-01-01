// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type AccountingPeriod = {
  id: Int64;
  profile_name: string;
  period_start: string;
  period_end: string;
  status: AccountingPeriodStatus;
  previous_period_id: Int64;
  closed_at: string;
  closed_by_user_id: string;
  period_type: AccountingPeriodType;
};

export const AccountingPeriodStatus = { Unspecified: 0, Open: 1, Closed: 2 } as const;
export type AccountingPeriodStatus = (typeof AccountingPeriodStatus)[keyof typeof AccountingPeriodStatus];

export const AccountingPeriodType = { Unspecified: 0, Month: 1, Year: 2, Partial: 3 } as const;
export type AccountingPeriodType = (typeof AccountingPeriodType)[keyof typeof AccountingPeriodType];

export type AccountingStatus = {
  all_journals_balanced: boolean;
  journal_count: Int64;
  balanced_journal_count: Int64;
  unbalanced_journal_count: Int64;
  calculated_at: string;
};

export type BalanceSheet = {
  rows: FinancialStatementRow[];
  assets: proto_common.Money | null;
  equity_and_liabilities: proto_common.Money | null;
  untransferred_result: proto_common.Money | null;
  difference: proto_common.Money | null;
};

export type CarryForwardAllocation = {
  transfer_id: Int64;
  line_id: Int64;
  line_label: string;
  source_account: string;
  source_amount: proto_common.Money | null;
  share: string;
  target_account: string;
  amount: proto_common.Money | null;
  denomination_currency: string;
  quantity: proto_common.Money | null;
  is_counter: boolean;
  journal_id: Int64;
};

export type CarryForwardProblem = {
  kind: CarryForwardProblemKind;
  transfer_id: Int64;
  line_ids: Int64[];
  account: string;
  amount: proto_common.Money | null;
  denomination_currency: string;
  quantity: proto_common.Money | null;
};

export const CarryForwardProblemKind = { Unspecified: 0, LeftBehind: 1, UsedTwice: 2, RestConflict: 3, MissingTarget: 4, QuantityNotCarried: 5, FixedFromZero: 6, MatchesNothing: 7, Unbalanced: 8 } as const;
export type CarryForwardProblemKind = (typeof CarryForwardProblemKind)[keyof typeof CarryForwardProblemKind];

export type CarryForwardSource = {
  transfer_id: Int64;
  source_period_id: Int64;
  source_profile_name: string;
  status: OpeningBalanceStatus;
  conversion_rate: string;
  stored_at: string;
  accounts: CarryForwardSourceAccount[];
};

export type CarryForwardSourceAccount = {
  account: string;
  balance: proto_common.Money | null;
  converted: proto_common.Money | null;
  taken: proto_common.Money | null;
  denomination_currency: string;
  quantity: proto_common.Money | null;
  taken_quantity: proto_common.Money | null;
};

export const FinancialReportBasis = { Unspecified: 0, Posted: 1, BeforeTechnicalClosing: 2, IncludeOpenJournals: 3 } as const;
export type FinancialReportBasis = (typeof FinancialReportBasis)[keyof typeof FinancialReportBasis];

export type FinancialReportBundle = {
  calculation_version: number;
  source: FinancialReportSource | null;
  trial_balance: GetTrialBalanceResponse | null;
  balance_sheet: BalanceSheet | null;
  profit_and_loss: ProfitAndLoss | null;
  problems: FinancialReportProblem[];
};

export const FinancialReportPeriodState = { Unspecified: 0, SameClosedPeriod: 1, ReopenedOrChanged: 2, Removed: 3 } as const;
export type FinancialReportPeriodState = (typeof FinancialReportPeriodState)[keyof typeof FinancialReportPeriodState];

export type FinancialReportProblem = {
  kind: FinancialReportProblemKind;
  account: string;
  message: string;
};

export const FinancialReportProblemKind = { Unspecified: 0, UnexpectedBalanceSide: 1, UnbalancedOpening: 2, UnbalancedMovement: 3, UnbalancedClosing: 4, UnadjustedOpenPeriod: 5 } as const;
export type FinancialReportProblemKind = (typeof FinancialReportProblemKind)[keyof typeof FinancialReportProblemKind];

export type FinancialReportSource = {
  period: AccountingPeriod | null;
  currency: string;
  account_catalogue: string;
  account_catalogue_id: Int64;
  basis: FinancialReportBasis;
  closing_journals: TechnicalClosingJournal[];
  rows: FinancialReportSourceRow[];
  periods: AccountingPeriod[];
};

export type FinancialReportSourceRow = {
  account_segments: string[];
  denomination_currency: string;
  statement_class: ReportStatementClass;
  balance_side: ReportBalanceSide;
  opening_balance: proto_common.Money | null;
  period_debit: proto_common.Money | null;
  period_credit: proto_common.Money | null;
  closing_balance: proto_common.Money | null;
  excluded_debit: proto_common.Money | null;
  excluded_credit: proto_common.Money | null;
};

export type FinancialReportSummary = {
  id: Int64;
  period_id: Int64;
  period_start: string;
  period_end: string;
  created_at: string;
  created_by_user_id: string;
  calculation_version: number;
};

export type FinancialStatementRow = {
  account: string;
  statement_class: ReportStatementClass;
  amount: proto_common.Money | null;
};

export type GetTrialBalanceResponse = {
  period: AccountingPeriod | null;
  currency: string;
  rows: TrialBalanceRow[];
  totals: TrialBalanceTotals | null;
};

export type Journal = {
  id: Int64;
  profile_name: string;
  currency: string;
  description: string;
  created_at: string;
  lines: JournalLine[];
  total_debit: proto_common.Money | null;
  total_credit: proto_common.Money | null;
  balance: proto_common.Money | null;
  closed: boolean;
  closed_at: string;
  closed_by_user_id: string;
  journal_name: string;
  accounting_period_id: Int64;
  period_start: string;
  period_end: string;
};

export type JournalLine = {
  id: Int64;
  line_number: number;
  side: JournalSide;
  account: string;
  amount: proto_common.Money | null;
  description: string;
  deleted: boolean;
  created_at: string;
  deleted_at: string;
  source_table_name: string;
  source_record_id: Int64;
  source_record_revision: Int64;
  supersedes_line_id: Int64;
  correction_reason: string;
  corrected_by_user_id: string;
  original: proto_common.Money | null;
  conversion_evidence_id: Int64;
  conversion_table_definition_id: Int64;
  posting_date: string;
};

export const JournalSide = { Unspecified: 0, Debit: 1, Credit: 2 } as const;
export type JournalSide = (typeof JournalSide)[keyof typeof JournalSide];

export type JournalSummary = {
  journal_id: Int64;
  journal_name: string;
  currency: string;
  description: string;
  total_debit: proto_common.Money | null;
  total_credit: proto_common.Money | null;
  balance: proto_common.Money | null;
  active_line_count: Int64;
  closed: boolean;
  created_at: string;
  accounting_period_id: Int64;
  period_start: string;
  period_end: string;
  first_posting_date: string;
  last_posting_date: string;
};

export type ListAccountingPeriodsResponse = {
  periods: AccountingPeriod[];
};

export type ListCarryForwardResponse = {
  target_period_id: Int64;
  currency: string;
  sources: CarryForwardSource[];
  allocations: CarryForwardAllocation[];
  opening_total: proto_common.Money | null;
  problems: CarryForwardProblem[];
};

export type ListFinancialReportsResponse = {
  reports: FinancialReportSummary[];
  next_before_id: Int64;
};

export type ListPeriodBalancesResponse = {
  balances: PeriodBalance[];
  denomination_balances: PeriodDenominationBalance[];
  revaluation_preview: string;
};

export type ListUnbalancedJournalsResponse = {
  journals: UnbalancedJournalSummary[];
  total_unbalanced_count: Int64;
  next_page_token: string;
};

export const OpeningBalanceStatus = { Unspecified: 0, Provisional: 1, Final: 2 } as const;
export type OpeningBalanceStatus = (typeof OpeningBalanceStatus)[keyof typeof OpeningBalanceStatus];

export type PeriodBalance = {
  period_id: Int64;
  account: string;
  currency: string;
  opening_balance: proto_common.Money | null;
  period_debit: proto_common.Money | null;
  period_credit: proto_common.Money | null;
  closing_balance: proto_common.Money | null;
};

export type PeriodDenominationBalance = {
  period_id: Int64;
  account: string;
  denomination_currency: string;
  opening_quantity: proto_common.Money | null;
  period_debit_quantity: proto_common.Money | null;
  period_credit_quantity: proto_common.Money | null;
  closing_quantity: proto_common.Money | null;
};

export type ProfileApproval = {
  profile_name: string;
  approved: boolean;
  approved_at: string;
  approved_by_user_id: string;
};

export type ProfitAndLoss = {
  rows: FinancialStatementRow[];
  expenses: proto_common.Money | null;
  revenue: proto_common.Money | null;
  result: proto_common.Money | null;
};

export const ReportBalanceSide = { Unspecified: 0, Debit: 1, Credit: 2, Either: 3 } as const;
export type ReportBalanceSide = (typeof ReportBalanceSide)[keyof typeof ReportBalanceSide];

export const ReportStatementClass = { Unspecified: 0, Assets: 1, EquityAndLiabilities: 2, Expenses: 3, Revenue: 4 } as const;
export type ReportStatementClass = (typeof ReportStatementClass)[keyof typeof ReportStatementClass];

export type SavedFinancialReport = {
  id: Int64;
  created_at: string;
  created_by_user_id: string;
  report: FinancialReportBundle | null;
  period_state: FinancialReportPeriodState;
};

export type SearchJournalsResponse = {
  journals: JournalSummary[];
  total_count: Int64;
  next_page_token: string;
};

export type TechnicalClosingJournal = {
  journal_id: Int64;
  kind: TechnicalClosingKind;
  closing_account: string;
};

export const TechnicalClosingKind = { Unspecified: 0, IncomeTransfer: 1, BalanceTransfer: 2 } as const;
export type TechnicalClosingKind = (typeof TechnicalClosingKind)[keyof typeof TechnicalClosingKind];

export type TrialBalanceRow = {
  account: string;
  depth: number;
  is_summary: boolean;
  currency: string;
  opening_debit: proto_common.Money | null;
  opening_credit: proto_common.Money | null;
  period_debit: proto_common.Money | null;
  period_credit: proto_common.Money | null;
  closing_debit: proto_common.Money | null;
  closing_credit: proto_common.Money | null;
};

export type TrialBalanceTotals = {
  opening_debit: proto_common.Money | null;
  opening_credit: proto_common.Money | null;
  period_debit: proto_common.Money | null;
  period_credit: proto_common.Money | null;
  closing_debit: proto_common.Money | null;
  closing_credit: proto_common.Money | null;
};

export type UnbalancedJournalSummary = {
  journal_id: Int64;
  description: string;
  currency: string;
  total_debit: proto_common.Money | null;
  total_credit: proto_common.Money | null;
  balance: proto_common.Money | null;
  missing_side: JournalSide;
  missing_amount: proto_common.Money | null;
  active_line_count: Int64;
  created_at: string;
  journal_name: string;
  accounting_period_id: Int64;
  period_start: string;
  period_end: string;
};
