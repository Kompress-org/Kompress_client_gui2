// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type AccountingCommandInput = {
  operation?: AccountingCommandOperationInput | null;
};

export type AccountingCommandOperationInput = { Post: PostRequestInput } | { SaveObligation: SaveObligationRequestInput } | { Reverse: ReverseRequest };

export type AccountingResult = {
  result: AccountingResultResult | null;
};

export type AccountingResultResult = { Posting: Posting } | { Obligation: Obligation };

export type BookClass = {
  id: string;
  name: string;
  book: ClassBook;
  line_id: string;
  retired: boolean;
  revision: string;
};

export const BookKind = { Unspecified: 0, CashAccount: 1, Transit: 2, Receivable: 3, Payable: 4, Register: 5 } as const;
export type BookKind = (typeof BookKind)[keyof typeof BookKind];

export type BookLine = {
  book: BookKind;
  item_id: string;
  label: string;
  currency: string;
  opening: proto_common.Money | null;
  increases: proto_common.Money | null;
  decreases: proto_common.Money | null;
  closing: proto_common.Money | null;
  opening_accounting: proto_common.Money | null;
  increases_accounting: proto_common.Money | null;
  decreases_accounting: proto_common.Money | null;
  closing_accounting: proto_common.Money | null;
  quantity_unit: string;
  opening_quantity: string;
  closing_quantity: string;
  class_id: string;
  counterparty: string;
  line_id: string;
};

export type BookSummary = {
  period: Period | null;
  lines: BookLine[];
  accounting_currency: string;
};

export type CashAccount = {
  id: string;
  name: string;
  kind: CashAccountKind;
  currency: string;
  iban: string;
  balance: proto_common.Money | null;
  balance_accounting: proto_common.Money | null;
  line_id: string;
  overdraft_line_id: string;
};

export type CashAccountInput = {
  id: string;
  name: string;
  kind: CashAccountKind;
  currency: string;
  iban: string;
  balance?: proto_common.Money | null;
  balance_accounting?: proto_common.Money | null;
  line_id: string;
  overdraft_line_id: string;
};

export const CashAccountKind = { Unspecified: 0, Cash: 1, Bank: 2 } as const;
export type CashAccountKind = (typeof CashAccountKind)[keyof typeof CashAccountKind];

export type Category = {
  id: string;
  name: string;
  kind: CategoryKind;
  line_id: string;
  retired: boolean;
  revision: string;
};

export const CategoryKind = { Unspecified: 0, Income: 1, Expense: 2 } as const;
export type CategoryKind = (typeof CategoryKind)[keyof typeof CategoryKind];

export type CategoryTotal = {
  category_id: string;
  name: string;
  kind: CategoryKind;
  line_id: string;
  amount_accounting: proto_common.Money | null;
};

export const ClassBook = { Unspecified: 0, Register: 1, Receivable: 2, Payable: 3 } as const;
export type ClassBook = (typeof ClassBook)[keyof typeof ClassBook];

export type ClosePeriodRequest = {
  profile_name: string;
  period_id: string;
  expected_fingerprint: string;
};

export type ClosingCheck = {
  kind: ClosingCheckKind;
  blocking: boolean;
  passed: boolean;
  items: string[];
};

export const ClosingCheckKind = { Unspecified: 0, ForeignCashRevalued: 1, ForeignObligationsRevalued: 2, InventoryCounted: 3, InventoryAgrees: 4, TransitCleared: 5, OverdueReceivables: 6 } as const;
export type ClosingCheckKind = (typeof ClosingCheckKind)[keyof typeof ClosingCheckKind];

export type ClosingChecklist = {
  checks: ClosingCheck[];
};

export type Comparatives = {
  period_id: string;
  revision: string;
  previous_starts_on: string;
  previous_ends_on: string;
  source_reference: string;
  balances: StatementLine[];
  omitted: boolean;
};

export type ComparativesInput = {
  period_id: string;
  revision: string;
  previous_starts_on: string;
  previous_ends_on: string;
  source_reference: string;
  balances: StatementLineInput[];
  omitted: boolean;
};

export type ExecuteBatchRequestInput = {
  profile_name: string;
  request_key: string;
  commands: AccountingCommandInput[];
};

export type ExecuteBatchResponse = {
  results: AccountingResult[];
};

export type FormLine = {
  id: string;
  revision: string;
  statement: Statement;
  form_row: number;
  label: string;
  section: LineSection;
  parts: FormLinePart[];
  retired: boolean;
};

export type FormLinePart = {
  line_id: string;
  subtract: boolean;
};

export type InventoryCount = {
  id: string;
  period_id: string;
  counted_on: string;
  document_number: string;
  responsible: string;
  note: string;
  lines: InventoryCountLine[];
  created_at: string;
};

export type InventoryCountInput = {
  id: string;
  period_id: string;
  counted_on: string;
  document_number: string;
  responsible: string;
  note: string;
  lines: InventoryCountLineInput[];
  created_at: string;
};

export type InventoryCountLine = {
  item_id: string;
  book_quantity: string;
  book_value_accounting: proto_common.Money | null;
  counted_quantity: string;
  counted_value_accounting: proto_common.Money | null;
};

export type InventoryCountLineInput = {
  item_id: string;
  book_quantity: string;
  book_value_accounting?: proto_common.Money | null;
  counted_quantity: string;
  counted_value_accounting?: proto_common.Money | null;
};

export const LineSection = { Unspecified: 0, Income: 1, Expense: 2, Asset: 3, Liability: 4 } as const;
export type LineSection = (typeof LineSection)[keyof typeof LineSection];

export const LineTarget = { Unspecified: 0, CashAccount: 1, Transit: 2, Obligation: 3, RegisterItem: 4, Category: 5 } as const;
export type LineTarget = (typeof LineTarget)[keyof typeof LineTarget];

export type Obligation = {
  id: string;
  revision: string;
  kind: ObligationKind;
  document_number: string;
  counterparty: string;
  issued_on: string;
  due_on: string;
  description: string;
  currency: string;
  outstanding: proto_common.Money | null;
  outstanding_accounting: proto_common.Money | null;
  source: SourceRecord | null;
  class_id: string;
  line_id: string;
};

export type ObligationInput = {
  id: string;
  revision: string;
  kind: ObligationKind;
  document_number: string;
  counterparty: string;
  issued_on: string;
  due_on: string;
  description: string;
  currency: string;
  outstanding?: proto_common.Money | null;
  outstanding_accounting?: proto_common.Money | null;
  source?: SourceRecord | null;
  class_id: string;
  line_id: string;
};

export const ObligationKind = { Unspecified: 0, Receivable: 1, Payable: 2 } as const;
export type ObligationKind = (typeof ObligationKind)[keyof typeof ObligationKind];

export type OpenPeriodRequest = {
  profile_name: string;
  starts_on: string;
  ends_on: string;
};

export type Period = {
  id: string;
  starts_on: string;
  ends_on: string;
  state: PeriodState;
  closed_at: string;
};

export const PeriodState = { Unspecified: 0, Open: 1, Closed: 2 } as const;
export type PeriodState = (typeof PeriodState)[keyof typeof PeriodState];

export type PostRequestInput = {
  profile_name: string;
  request_key: string;
  posting?: PostingInput | null;
};

export type Posting = {
  id: string;
  period_id: string;
  booked_on: string;
  document_number: string;
  description: string;
  kind: PostingKind;
  lines: PostingLine[];
  exchange_rate: string;
  exchange_rate_evidence: string;
  reverses_posting_id: string;
  closes_posting_id: string;
  source: SourceRecord | null;
  created_at: string;
  conversion_evidence_id: Int64;
  conversion_table_definition_id: Int64;
};

export type PostingInput = {
  id: string;
  period_id: string;
  booked_on: string;
  document_number: string;
  description: string;
  kind: PostingKind;
  lines: PostingLineInput[];
  exchange_rate: string;
  exchange_rate_evidence: string;
  reverses_posting_id: string;
  closes_posting_id: string;
  source?: SourceRecord | null;
  created_at: string;
  conversion_evidence_id: Int64;
  conversion_table_definition_id: Int64;
};

export const PostingKind = { Unspecified: 0, Ordinary: 1, Opening: 2, Closing: 3, Revaluation: 4, Reversal: 5 } as const;
export type PostingKind = (typeof PostingKind)[keyof typeof PostingKind];

export type PostingLine = {
  target: LineTarget;
  item_id: string;
  transfer_reference: string;
  category_id: string;
  amount_accounting: proto_common.Money | null;
  amount: proto_common.Money | null;
  quantity: string;
};

export type PostingLineInput = {
  target: LineTarget;
  item_id: string;
  transfer_reference: string;
  category_id: string;
  amount_accounting?: proto_common.Money | null;
  amount?: proto_common.Money | null;
  quantity: string;
};

export const RatePolicy = { Unspecified: 0, Published: 1, Saved: 2 } as const;
export type RatePolicy = (typeof RatePolicy)[keyof typeof RatePolicy];

export type RegisterItem = {
  id: string;
  class_id: string;
  name: string;
  reference: string;
  description: string;
  quantity_unit: string;
  quantity: string;
  value_accounting: proto_common.Money | null;
};

export type RegisterItemInput = {
  id: string;
  class_id: string;
  name: string;
  reference: string;
  description: string;
  quantity_unit: string;
  quantity: string;
  value_accounting?: proto_common.Money | null;
};

export type ReopenPeriodRequest = {
  profile_name: string;
  period_id: string;
  expected_fingerprint: string;
  reason: string;
  preview_token: string;
};

export const RevaluationMode = { Unspecified: 0, Manual: 1, Automatic: 2, NotApplicable: 3 } as const;
export type RevaluationMode = (typeof RevaluationMode)[keyof typeof RevaluationMode];

export type RevaluationRule = {
  id: string;
  revision: string;
  cash_account_id: string;
  class_id: string;
  mode: RevaluationMode;
  reason: string;
  rate_policy: RatePolicy;
  rate_source: string;
  gain_category_id: string;
  loss_category_id: string;
};

export type RevalueRequest = {
  profile_name: string;
  request_key: string;
  period_id: string;
  target: LineTarget;
  item_id: string;
  exchange_rate: string;
  exchange_rate_evidence: string;
  document_number: string;
  description: string;
};

export type ReverseRequest = {
  profile_name: string;
  request_key: string;
  posting_id: string;
  booked_on: string;
  document_number: string;
  reason: string;
};

export type SaveBookClassRequestInput = {
  profile_name: string;
  book_class?: BookClass | null;
};

export type SaveCashAccountRequestInput = {
  profile_name: string;
  account?: CashAccountInput | null;
};

export type SaveCategoryRequestInput = {
  profile_name: string;
  category?: Category | null;
};

export type SaveComparativesRequestInput = {
  profile_name: string;
  comparatives?: ComparativesInput | null;
};

export type SaveFormLineRequestInput = {
  profile_name: string;
  line?: FormLine | null;
};

export type SaveInventoryCountRequestInput = {
  profile_name: string;
  request_key: string;
  count?: InventoryCountInput | null;
};

export type SaveObligationRequestInput = {
  profile_name: string;
  obligation?: ObligationInput | null;
  posting?: PostingInput | null;
};

export type SaveRegisterItemRequestInput = {
  profile_name: string;
  item?: RegisterItemInput | null;
};

export type SaveRevaluationRuleRequestInput = {
  profile_name: string;
  rule?: RevaluationRule | null;
};

export type SaveSettingsRequestInput = {
  profile_name: string;
  settings?: Settings | null;
};

export type SaveTableWorkflowRequestInput = {
  profile_name: string;
  workflow?: TableWorkflowInput | null;
};

export type Settings = {
  revision: string;
  allow_reopening: boolean;
  transit_line_id: string;
};

export type SourceRecord = {
  table_id: string;
  record_id: string;
  revision: string;
};

export const Statement = { Unspecified: 0, IncomeAndExpenses: 1, AssetsAndLiabilities: 2 } as const;
export type Statement = (typeof Statement)[keyof typeof Statement];

export type StatementLine = {
  line_id: string;
  label: string;
  total: boolean;
  amount_accounting: proto_common.Money | null;
  previous_amount_accounting: proto_common.Money | null;
  form_row: number;
};

export type StatementLineInput = {
  line_id: string;
  label: string;
  total: boolean;
  amount_accounting?: proto_common.Money | null;
  previous_amount_accounting?: proto_common.Money | null;
  form_row: number;
};

export type Statements = {
  period: Period | null;
  income_and_expenses: StatementLine[];
  assets_and_liabilities: StatementLine[];
  categories: CategoryTotal[];
  cash_balance_accounting: proto_common.Money | null;
  bank_balance_accounting: proto_common.Money | null;
  transfers_in_transit_accounting: proto_common.Money | null;
  generated_at: string;
  final: boolean;
  fingerprint: string;
  accounting_currency: string;
};

export type StatementsRequest = {
  profile_name: string;
  period_id: string;
};

export type TableWorkflow = {
  table_id: string;
  revision: string;
  enabled: boolean;
  operation: WorkflowOperation;
  posting_column_id: string;
  fields: WorkflowMapping[];
  lines: WorkflowLine[];
};

export type TableWorkflowInput = {
  table_id: string;
  revision: string;
  enabled: boolean;
  operation: WorkflowOperation;
  posting_column_id: string;
  fields: WorkflowMappingInput[];
  lines: WorkflowLineInput[];
};

export type TableWorkflowRequest = {
  profile_name: string;
  table_id: string;
};

export const WorkflowField = { Unspecified: 0, Period: 1, Date: 2, Document: 3, Description: 4, Kind: 5, RateEvidence: 6, OriginalPosting: 7, ObligationKind: 8, Counterparty: 9, DueDate: 10, Currency: 11, Classification: 12, StatementLine: 13, IssueDate: 14 } as const;
export type WorkflowField = (typeof WorkflowField)[keyof typeof WorkflowField];

export type WorkflowLine = {
  target: LineTarget;
  item: WorkflowValue | null;
  category_id: string;
  amount_accounting: WorkflowValue | null;
  amount: WorkflowValue | null;
  quantity: WorkflowValue | null;
  negate: boolean;
};

export type WorkflowLineInput = {
  target: LineTarget;
  item?: WorkflowValue | null;
  category_id: string;
  amount_accounting?: WorkflowValue | null;
  amount?: WorkflowValue | null;
  quantity?: WorkflowValue | null;
  negate: boolean;
};

export type WorkflowMapping = {
  field: WorkflowField;
  value: WorkflowValue | null;
};

export type WorkflowMappingInput = {
  field: WorkflowField;
  value?: WorkflowValue | null;
};

export const WorkflowOperation = { Unspecified: 0, Post: 1, SaveObligation: 2, Reverse: 3 } as const;
export type WorkflowOperation = (typeof WorkflowOperation)[keyof typeof WorkflowOperation];

export type WorkflowValue = {
  column_id: string;
  constant: string;
};

export type Workspace = {
  periods: Period[];
  cash_accounts: CashAccount[];
  postings: Posting[];
  obligations: Obligation[];
  register_items: RegisterItem[];
  settings: Settings | null;
  comparatives: Comparatives | null;
  inventory_counts: InventoryCount[];
  categories: Category[];
  classes: BookClass[];
  revaluation_rules: RevaluationRule[];
  form_lines: FormLine[];
  accounting_currency: string;
};

export type WorkspaceRequest = {
  profile_name: string;
  period_id: string;
};
