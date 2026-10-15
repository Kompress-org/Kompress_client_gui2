export const SourceKind = { Payment: 1, Invoice: 2, Ledger: 3 } as const;
export type SourceKind = typeof SourceKind[keyof typeof SourceKind];
export const Flow = { Signed: 1, Incoming: 2, Outgoing: 3, DebitCredit: 4 } as const;
export const EntryState = { Unmatched: 1, Partial: 2, Matched: 3, Conflict: 4 } as const;
export const MatchState = { Confirmed: 1, Reversed: 2 } as const;
export const ReviewState = { Complete: 1, Attention: 2, Setup: 3 } as const;
export const MatchPurpose = { Allocation: 1, LinkedInvoice: 2, NoInvoice: 3 } as const;
export type MatchPurpose = typeof MatchPurpose[keyof typeof MatchPurpose];
export const Bank = { Vub: 1, Slsp: 2, Tatra: 3, Csob: 4, Unicredit: 5, Fio: 6, Prima: 7, Other: 8 } as const;
export const bankNames: Record<number, string> = { 1: "VÚB", 2: "SLSP", 3: "Tatra banka", 4: "ČSOB", 5: "UniCredit", 6: "Fio", 7: "Prima banka" };

export type SourceBinding = {
  id: string; revision: string; kind: SourceKind; table_id: string; amount_column_id: string; date_column_id: string;
  reference_column_id: string; counterparty_column_id: string; account_column_id: string;
  currency_column_id: string; flow: 1 | 2 | 3 | 4; credit_column_id: string;
};
export type BankBinding = {
  id: string; revision: string; name: string; account_table_id: string; account_row_id: string;
  iban_column_id: string; currency_column_id: string; account_link_column_id: string; sources: SourceBinding[];
  ledger_start_date: string; ledger_opening_balance: string; iban: string; currency: string; bank: number;
};
export type BankColumn = { id: string; name: string; field_type: string; currency: string; linked_table_id: string };
export type BankTable = { id: string; name: string; columns: BankColumn[] };
export type BankStatement = {
  id: string; binding_id: string; bank_reference: string; iban: string; currency: string;
  from_date: string; to_date: string; opening_balance: string; closing_balance: string;
  imported_at: string; import_id: string; filename: string; parser_version: string;
};
export type BankEntry = {
  id: string; bank_reference: string; booking_date: string; value_date: string; amount: string; currency: string;
  reference: string; counterparty: string; counterparty_iban: string; description: string; reversal: boolean;
  payment_state: number; invoice_state: number; ledger_state: number; bank_transaction_code: string;
};
export type BankIssue = { kind: number; message: string; entry_id: string; record_id: string; blocking: boolean; duplicate_statement_reference: string; duplicate_entry_index: number };
export type BankPreview = { token: string; file_sha256: string; statements: { statement: BankStatement; entries: BankEntry[]; issues: BankIssue[] }[]; issues: BankIssue[]; can_commit: boolean; binding_id: string; existing_import_id: string };
export type DuplicateDecision = { statement_reference: string; entry_index: number; choice: 0 | 1 | 2; existing_entry_id: string; reason: string; existing_statement_reference: string; existing_entry_index: number };
export type BankRecord = { kind: SourceKind; table_id: string; row_id: string; version: string };
export type BankAllocation = { record: BankRecord; amount: string };
export type BankMatch = { id: string; entry_id: string; kind: SourceKind; allocations: BankAllocation[]; state: number; created_at: string; created_by: string; reason: string; mapping_fingerprint: string; purpose: MatchPurpose };
export type BankHistory = { id: string; created_at: string; actor: string; action: string; reason: string; match_id: string };
export type BankDetail = { statement: BankStatement; entries: BankEntry[]; matches: BankMatch[]; history: BankHistory[] };
export type BankCandidate = { record: BankRecord; amount: string; remaining_amount: string; reference: string; counterparty: string; date: string; evidence: string[]; evidence_codes: number[] };
export type BankSuggestions = { candidates: BankCandidate[]; ambiguous: boolean };
export type BankReconciliation = {
  id: string; binding_id: string; through_date: string; reconciled_through: string;
  statement_opening_balance: string; statement_closing_balance: string; ledger_opening_balance: string;
  ledger_closing_balance: string; issues: BankIssue[]; created_at: string; source_fingerprint: string;
};
export type BankWorkspace = { bindings: BankBinding[]; tables: BankTable[]; statements: BankStatement[]; support: { bank: number; format: number; state: number; description: string }[] };

type Validator = (value: unknown) => boolean;
const text: Validator = (value) => typeof value === "string";
const id: Validator = (value) => typeof value === "string" && /^[1-9]\d*$/.test(value) && value.length <= 19 && BigInt(value) <= 9223372036854775807n;
const optionalId: Validator = (value) => value === "" || id(value);
const amount: Validator = (value) => typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) && value.length <= 128;
const optionalAmount: Validator = (value) => value === "" || amount(value);
const date: Validator = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const optionalDate: Validator = (value) => value === "" || date(value);
const bool: Validator = (value) => typeof value === "boolean";
const enumeration = (...values: number[]): Validator => (value) => typeof value === "number" && values.includes(value);
const array = (item: Validator): Validator => (value) => Array.isArray(value) && value.every(item);
const object = (fields: Record<string, Validator>): Validator => (value) => !!value && typeof value === "object" && !Array.isArray(value)
  && Object.entries(fields).every(([key, validate]) => validate((value as Record<string, unknown>)[key]));
const kind = enumeration(1, 2, 3);
const source = object({ id, revision: id, kind, table_id: id, amount_column_id: id, date_column_id: id, reference_column_id: optionalId,
  counterparty_column_id: optionalId, account_column_id: optionalId, currency_column_id: optionalId, credit_column_id: optionalId, flow: enumeration(1, 2, 3, 4) });
const binding = object({ id, revision: id, name: text, account_table_id: id, account_row_id: id, iban_column_id: id, currency_column_id: id,
  account_link_column_id: optionalId, sources: array(source), ledger_start_date: date, ledger_opening_balance: amount, iban: text, currency: text, bank: enumeration(1, 2, 3, 4, 5, 6, 7, 8) });
const statement = object({ id: optionalId, binding_id: id, bank_reference: text, iban: text, currency: text, from_date: date, to_date: date,
  opening_balance: amount, closing_balance: amount, imported_at: text, import_id: optionalId, filename: text, parser_version: text });
const entry = object({ id: optionalId, bank_reference: text, booking_date: date, value_date: optionalDate, amount, currency: text, reference: text,
  counterparty: text, counterparty_iban: text, description: text, reversal: bool, payment_state: enumeration(0, 1, 2, 3, 4),
  invoice_state: enumeration(0, 1, 2, 3, 4), ledger_state: enumeration(0, 1, 2, 3, 4), bank_transaction_code: text });
const issue = object({ kind: enumeration(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13), message: text, entry_id: text, record_id: optionalId, blocking: bool, duplicate_statement_reference: text, duplicate_entry_index: (value) => typeof value === "number" && Number.isInteger(value) && value >= 0 });
const record = object({ kind, table_id: id, row_id: id, version: id });
const allocation = object({ record, amount });
const match = object({ id, entry_id: id, kind, allocations: array(allocation), state: enumeration(1, 2), created_at: text, created_by: text, reason: text, mapping_fingerprint: text, purpose: enumeration(1, 2, 3) });
const history = object({ id, created_at: text, actor: text, action: text, reason: text, match_id: optionalId });
function parse<T>(value: unknown, validate: Validator): T {
  if (!validate(value)) throw new Error("Invalid bank reconciliation response");
  return value as T;
}
export const parseBankMatch = (value: unknown) => parse<BankMatch>(value, match);
export const parseBankBinding = (value: unknown) => parse<BankBinding>(value, binding);
export const parseBankWorkspace = (value: unknown) => parse<BankWorkspace>(value, object({
  bindings: array(binding), statements: array(statement),
  tables: array(object({ id, name: text, columns: array(object({ id, name: text, field_type: text, currency: text, linked_table_id: optionalId })) })),
  support: array(object({ bank: enumeration(1, 2, 3, 4, 5, 6, 7, 8), format: enumeration(1), state: enumeration(1, 2), description: text })),
}));
export const parseBankPreview = (value: unknown) => parse<BankPreview>(value, object({ token: text, file_sha256: text, can_commit: bool, binding_id: id, existing_import_id: optionalId, issues: array(issue),
  statements: array(object({ statement, entries: array(entry), issues: array(issue) })) }));
export const parseBankDetail = (value: unknown) => parse<BankDetail>(value, object({ statement, entries: array(entry), matches: array(match), history: array(history) }));
export const parseBankSuggestions = (value: unknown) => parse<BankSuggestions>(value, object({ ambiguous: bool,
  candidates: array(object({ record, amount, remaining_amount: amount, reference: text, counterparty: text, date, evidence: array(text) })) }));
export const parseBankReconciliation = (value: unknown) => parse<BankReconciliation>(value, object({ id, binding_id: id, through_date: date,
  reconciled_through: optionalDate, statement_opening_balance: optionalAmount, statement_closing_balance: optionalAmount,
  ledger_opening_balance: amount, ledger_closing_balance: amount, issues: array(issue), created_at: text, source_fingerprint: text }));

export function emptyBinding(): BankBinding {
  return { id: "", revision: "", name: "", account_table_id: "", account_row_id: "", iban_column_id: "", currency_column_id: "", account_link_column_id: "",
    sources: [], ledger_start_date: "", ledger_opening_balance: "0", iban: "", currency: "", bank: Bank.Other };
}
export const BANK_BINDINGS_TABLE = "bank_bindings";
export const BANK_BINDING_SOURCES_TABLE = "bank_binding_sources";
const bankCodes: Record<number, string> = { 1: "vub", 2: "slsp", 3: "tatra", 4: "csob", 5: "unicredit", 6: "fio", 7: "prima", 8: "other" };
const kindCodes: Record<number, string> = { 1: "payment", 2: "invoice", 3: "ledger" };
const flowCodes: Record<number, string> = { 1: "signed", 2: "incoming", 3: "outgoing", 4: "debit_credit" };
/** Record data for the `bank_bindings` row; the server reads IBAN and currency from the account record. */
export function bindingRecord(binding: BankBinding): Record<string, string> {
  return { name: binding.name, bank: bankCodes[binding.bank] ?? "", account_table_id: binding.account_table_id, account_row_id: binding.account_row_id,
    iban_column_id: binding.iban_column_id, currency_column_id: binding.currency_column_id, account_link_column_id: binding.account_link_column_id,
    ledger_start_date: binding.ledger_start_date, ledger_opening_balance: binding.ledger_opening_balance };
}
export function sourceRecord(bindingId: string, source: SourceBinding): Record<string, string> {
  return { binding_id: bindingId, kind: kindCodes[source.kind] ?? "", table_id: source.table_id, amount_column_id: source.amount_column_id,
    credit_column_id: source.credit_column_id, date_column_id: source.date_column_id, reference_column_id: source.reference_column_id,
    counterparty_column_id: source.counterparty_column_id, account_column_id: source.account_column_id, currency_column_id: source.currency_column_id,
    flow: flowCodes[source.flow] ?? "" };
}
export function entryState(entry: BankEntry, kind: SourceKind): number {
  return kind === SourceKind.Payment ? entry.payment_state : kind === SourceKind.Invoice ? entry.invoice_state : entry.ledger_state;
}
export function candidateKey(record: BankRecord): string { return `${record.kind}:${record.table_id}:${record.row_id}:${record.version}`; }
export function selectedAllocations(candidates: BankCandidate[], amounts: Record<string, string>): BankAllocation[] {
  return candidates.filter((candidate) => !!amounts[candidateKey(candidate.record)]).map((candidate) => {
    const value = amounts[candidateKey(candidate.record)];
    if (!amount(value) || value.startsWith("-") || !/[1-9]/.test(value)) throw new Error("Enter a positive allocation amount");
    return { record: candidate.record, amount: value };
  });
}

export function canCommitPreview(preview: BankPreview, decisions: DuplicateDecision[]): boolean {
  if (!preview.token || preview.issues.some((issue) => issue.blocking)) return false;
  return preview.statements.every((statement) => statement.issues.every((issue) => !issue.blocking || (issue.kind === 4
    && decisions.some((decision) => decision.statement_reference === statement.statement.bank_reference && String(decision.entry_index) === issue.entry_id
      && !!decision.reason.trim() && (decision.choice === 1 || (decision.choice === 2 && (id(decision.existing_entry_id) || (!!issue.duplicate_statement_reference && decision.existing_statement_reference === issue.duplicate_statement_reference && decision.existing_entry_index === issue.duplicate_entry_index))))))));
}

export type ReviewGroup = { kind: SourceKind; state: number; remaining_amount: string; candidates: BankCandidate[]; proposed_allocations: BankAllocation[]; proposed_purpose: MatchPurpose; certain: boolean };
export type ReviewItem = { entry: BankEntry; groups: ReviewGroup[]; matches: BankMatch[] };
export type AccountReview = { binding_id: string; through_date: string; state: number; items: ReviewItem[]; issues: BankIssue[]; reconciliation: BankReconciliation | null;
  automatically_resolved: number; resolved_count: number; total_count: number; calculated_at: string };
export type ResolutionGroup = { kind: SourceKind; allocations: BankAllocation[]; purpose: MatchPurpose };
const candidate = object({ record, amount, remaining_amount: amount, reference: text, counterparty: text, date, evidence: array(text), evidence_codes: array(enumeration(1, 2, 3, 4, 5)) });
const count: Validator = (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const reviewGroup = object({ kind, state: enumeration(1, 2, 3, 4), remaining_amount: amount, candidates: array(candidate), proposed_allocations: array(allocation), proposed_purpose: enumeration(1, 2, 3), certain: bool });
export const parseAccountReview = (value: unknown) => parse<AccountReview>(value, object({ binding_id: id, through_date: optionalDate, state: enumeration(1, 2, 3),
  items: array(object({ entry, groups: array(reviewGroup), matches: array(match) })), issues: array(issue),
  reconciliation: (value) => { if (value === null) return true; try { parseBankReconciliation(value); return true; } catch { return false; } },
  automatically_resolved: count, resolved_count: count, total_count: count, calculated_at: text }));
export const parseTransactionResolution = (value: unknown) => parse<{ matches: BankMatch[] }>(value, object({ matches: array(match) }));
export function needsAttention(item: ReviewItem): boolean { return item.groups.some((group) => group.state !== EntryState.Matched); }
export function proposedResolution(item: ReviewItem): ResolutionGroup[] {
  return item.groups.filter((group) => group.state !== EntryState.Matched && group.proposed_allocations.length > 0)
    .map((group) => ({ kind: group.kind, purpose: group.proposed_purpose, allocations: group.proposed_allocations }));
}

export function minimumAmount(left: string, right: string): string {
  const parts = (value: string) => { if (!amount(value) || value.startsWith("-")) throw new Error("Invalid positive amount"); const [whole, fraction = ""] = value.split("."); return { coefficient: BigInt(whole + fraction), scale: fraction.length }; };
  const a = parts(left), b = parts(right), scale = Math.max(a.scale, b.scale);
  return a.coefficient * 10n ** BigInt(scale - a.scale) <= b.coefficient * 10n ** BigInt(scale - b.scale) ? left : right;
}
