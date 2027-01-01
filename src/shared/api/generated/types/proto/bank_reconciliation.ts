// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as proto_common from "../proto/common.ts";

export type AccountReview = {
  binding_id: string;
  through_date: string;
  state: ReviewState;
  items: ReviewItem[];
  problems: Problem[];
  reconciliation: Reconciliation | null;
  automatically_resolved: number;
  resolved_count: number;
  total_count: number;
  calculated_at: string;
};

export type Allocation = {
  record: RecordReference | null;
  amount: proto_common.Money | null;
};

export type AllocationInput = {
  record?: RecordReference | null;
  amount?: proto_common.Money | null;
};

export type AuditEvent = {
  id: string;
  created_at: string;
  actor: string;
  action: string;
  reason: string;
  match_id: string;
};

export const Bank = { Unspecified: 0, Vub: 1, Slsp: 2, Tatra: 3, Csob: 4, Unicredit: 5, Fio: 6, Prima: 7, Other: 8 } as const;
export type Bank = (typeof Bank)[keyof typeof Bank];

export type BankSupport = {
  bank: Bank;
  format: ImportFormat;
  state: SupportState;
  description: string;
};

export type Binding = {
  id: string;
  revision: string;
  name: string;
  account_table_id: string;
  account_row_id: string;
  iban_column_id: string;
  currency_column_id: string;
  sources: SourceBinding[];
  ledger_start_date: string;
  ledger_opening_balance: proto_common.Money | null;
  iban: string;
  currency: string;
  bank: Bank;
  account_link_column_id: string;
};

export type BindingInput = {
  id: string;
  revision: string;
  name: string;
  account_table_id: string;
  account_row_id: string;
  iban_column_id: string;
  currency_column_id: string;
  sources: SourceBinding[];
  ledger_start_date: string;
  ledger_opening_balance?: proto_common.Money | null;
  iban: string;
  currency: string;
  bank: Bank;
  account_link_column_id: string;
};

export type Candidate = {
  record: RecordReference | null;
  amount: proto_common.Money | null;
  remaining_amount: proto_common.Money | null;
  reference: string;
  counterparty: string;
  date: string;
  evidence: string[];
  evidence_codes: MatchEvidence[];
};

export type Column = {
  id: string;
  name: string;
  field_type: string;
  currency: string;
  linked_table_id: string;
};

export type CommitImportRequest = {
  profile_name: string;
  token: string;
  duplicate_decisions: DuplicateDecision[];
};

export type ConfirmMatchRequestInput = {
  profile_name: string;
  entry_id: string;
  kind: SourceKind;
  allocations: AllocationInput[];
  reason: string;
  operation_id: string;
  purpose: MatchPurpose;
};

export const DuplicateChoice = { Unspecified: 0, Separate: 1, Existing: 2 } as const;
export type DuplicateChoice = (typeof DuplicateChoice)[keyof typeof DuplicateChoice];

export type DuplicateDecision = {
  statement_reference: string;
  entry_index: number;
  choice: DuplicateChoice;
  existing_entry_id: string;
  reason: string;
  existing_statement_reference: string;
  existing_entry_index: number;
};

export type Entry = {
  id: string;
  bank_reference: string;
  booking_date: string;
  value_date: string;
  amount: proto_common.Money | null;
  reference: string;
  counterparty: string;
  counterparty_iban: string;
  description: string;
  reversal: boolean;
  payment_state: EntryState;
  invoice_state: EntryState;
  ledger_state: EntryState;
  bank_transaction_code: string;
};

export const EntryState = { Unspecified: 0, Unmatched: 1, Partial: 2, Matched: 3, Conflict: 4 } as const;
export type EntryState = (typeof EntryState)[keyof typeof EntryState];

export const Flow = { Unspecified: 0, Signed: 1, Incoming: 2, Outgoing: 3, DebitCredit: 4 } as const;
export type Flow = (typeof Flow)[keyof typeof Flow];

export const ImportFormat = { Unspecified: 0, Camt053: 1 } as const;
export type ImportFormat = (typeof ImportFormat)[keyof typeof ImportFormat];

export type ImportPreview = {
  token: string;
  file_sha256: string;
  statements: PreviewStatement[];
  problems: Problem[];
  can_commit: boolean;
  binding_id: string;
  existing_import_id: string;
};

export type ImportResult = {
  import_id: string;
  statement_ids: string[];
};

export type Match = {
  id: string;
  entry_id: string;
  kind: SourceKind;
  allocations: Allocation[];
  state: MatchState;
  created_at: string;
  created_by: string;
  reason: string;
  mapping_fingerprint: string;
  purpose: MatchPurpose;
};

export const MatchEvidence = { Unspecified: 0, Reference: 1, Amount: 2, Counterparty: 3, Date: 4, RecordLink: 5 } as const;
export type MatchEvidence = (typeof MatchEvidence)[keyof typeof MatchEvidence];

export const MatchPurpose = { Unspecified: 0, Allocation: 1, LinkedInvoice: 2, NoInvoice: 3 } as const;
export type MatchPurpose = (typeof MatchPurpose)[keyof typeof MatchPurpose];

export const MatchState = { Unspecified: 0, Confirmed: 1, Reversed: 2 } as const;
export type MatchState = (typeof MatchState)[keyof typeof MatchState];

export type MatchSuggestions = {
  candidates: Candidate[];
  ambiguous: boolean;
};

export type PreviewImportRequest = {
  profile_name: string;
  binding_id: string;
  filename: string;
  contents: number[];
  format: ImportFormat;
};

export type PreviewStatement = {
  statement: Statement | null;
  entries: Entry[];
  problems: Problem[];
};

export type Problem = {
  kind: ProblemKind;
  message: string;
  entry_id: string;
  record_id: string;
  blocking: boolean;
  duplicate_statement_reference: string;
  duplicate_entry_index: number;
};

export const ProblemKind = { Unspecified: 0, DuplicateFile: 1, DuplicateStatement: 2, Overlap: 3, PossibleDuplicate: 4, ReferenceConflict: 5, BalanceDifference: 6, StatementGap: 7, MissingLedger: 8, MissingBank: 9, AmountDifference: 10, StaleMatch: 11, Fee: 12, IncompleteCoverage: 13 } as const;
export type ProblemKind = (typeof ProblemKind)[keyof typeof ProblemKind];

export type ReconcileRequest = {
  profile_name: string;
  binding_id: string;
  through_date: string;
};

export type Reconciliation = {
  id: string;
  binding_id: string;
  through_date: string;
  reconciled_through: string;
  statement_opening_balance: proto_common.Money | null;
  statement_closing_balance: proto_common.Money | null;
  ledger_opening_balance: proto_common.Money | null;
  ledger_closing_balance: proto_common.Money | null;
  problems: Problem[];
  created_at: string;
  source_fingerprint: string;
};

export type RecordReference = {
  kind: SourceKind;
  table_id: string;
  row_id: string;
  revision: string;
};

export type ResolutionGroupInput = {
  kind: SourceKind;
  allocations: AllocationInput[];
  purpose: MatchPurpose;
};

export type ResolveTransactionRequestInput = {
  profile_name: string;
  entry_id: string;
  groups: ResolutionGroupInput[];
  reason: string;
  operation_id: string;
};

export type ReviewAccountRequest = {
  profile_name: string;
  binding_id: string;
  mode: ReviewMode;
};

export type ReviewGroup = {
  kind: SourceKind;
  state: EntryState;
  remaining_amount: proto_common.Money | null;
  candidates: Candidate[];
  proposed_allocations: Allocation[];
  proposed_purpose: MatchPurpose;
  certain: boolean;
};

export type ReviewItem = {
  entry: Entry | null;
  groups: ReviewGroup[];
  matches: Match[];
};

export const ReviewMode = { Unspecified: 0, Inspect: 1, ResolveCertain: 2 } as const;
export type ReviewMode = (typeof ReviewMode)[keyof typeof ReviewMode];

export const ReviewState = { Unspecified: 0, Complete: 1, Attention: 2, Setup: 3 } as const;
export type ReviewState = (typeof ReviewState)[keyof typeof ReviewState];

export type SaveConfigurationRequestInput = {
  profile_name: string;
  binding?: BindingInput | null;
};

export type SaveConfigurationResponse = {
  binding_id: string;
};

export type SourceBinding = {
  kind: SourceKind;
  table_id: string;
  amount_column_id: string;
  date_column_id: string;
  reference_column_id: string;
  counterparty_column_id: string;
  account_column_id: string;
  currency_column_id: string;
  flow: Flow;
  credit_column_id: string;
  id: string;
  revision: string;
};

export type SourceFile = {
  filename: string;
  contents: number[];
  sha256: string;
};

export type SourceFileRequest = {
  profile_name: string;
  import_id: string;
};

export const SourceKind = { Unspecified: 0, Payment: 1, Invoice: 2, Ledger: 3 } as const;
export type SourceKind = (typeof SourceKind)[keyof typeof SourceKind];

export type Statement = {
  id: string;
  binding_id: string;
  bank_reference: string;
  iban: string;
  currency: string;
  from_date: string;
  to_date: string;
  opening_balance: proto_common.Money | null;
  closing_balance: proto_common.Money | null;
  imported_at: string;
  import_id: string;
  filename: string;
  parser_version: string;
};

export type StatementDetail = {
  statement: Statement | null;
  entries: Entry[];
  matches: Match[];
  history: AuditEvent[];
};

export type StatementRequest = {
  profile_name: string;
  statement_id: string;
};

export type SuggestMatchesRequest = {
  profile_name: string;
  entry_id: string;
  kind: SourceKind;
  query: string;
};

export const SupportState = { Unspecified: 0, Unverified: 1, Confirmed: 2 } as const;
export type SupportState = (typeof SupportState)[keyof typeof SupportState];

export type Table = {
  id: string;
  name: string;
  columns: Column[];
};

export type TransactionResolution = {
  matches: Match[];
};

export type UndoMatchRequest = {
  profile_name: string;
  match_id: string;
  reason: string;
  preview_token: string;
};

export type Workspace = {
  bindings: Binding[];
  tables: Table[];
  statements: Statement[];
  support: BankSupport[];
};

export type WorkspaceRequest = {
  profile_name: string;
};
