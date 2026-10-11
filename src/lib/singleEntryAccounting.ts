import { isCanonicalDate } from "./temporal";
export const PeriodState = { Open: 1, Closed: 2 } as const;
export type PeriodState = typeof PeriodState[keyof typeof PeriodState];
export const CashAccountKind = { Cash: 1, Bank: 2 } as const;
export type CashAccountKind = typeof CashAccountKind[keyof typeof CashAccountKind];
export const PostingKind = { Ordinary: 1, Opening: 2, Closing: 3, Revaluation: 4, Reversal: 5 } as const;
export type PostingKind = typeof PostingKind[keyof typeof PostingKind];
export const LineTarget = { CashAccount: 1, Transit: 2, Obligation: 3, RegisterItem: 4, TaxCategory: 5 } as const;
export type LineTarget = typeof LineTarget[keyof typeof LineTarget];
export const TaxCategory = { GoodsSales: 1, ProductsAndServices: 2, OtherTaxableIncome: 3, StockPurchases: 4, Services: 5, Wages: 6, InsuranceAndContributions: 7, SocialFund: 8, OtherDeductibleExpense: 9, NonTaxableIncome: 10, NonDeductibleExpense: 11 } as const;
export type TaxCategory = typeof TaxCategory[keyof typeof TaxCategory];
export const ObligationKind = { Receivable: 1, Payable: 2 } as const;
export type ObligationKind = typeof ObligationKind[keyof typeof ObligationKind];
export const ObligationClass = { Trade: 1, Loan: 2, Advance: 3, Employment: 4, Tax: 5, Other: 6 } as const;
export type ObligationClass = typeof ObligationClass[keyof typeof ObligationClass];
export const RegisterKind = { TangibleAsset: 1, IntangibleAsset: 2, FinancialAsset: 3, InventoryOther: 4, CashEquivalent: 5, SocialFund: 6, VatReceivable: 7, VatPayable: 8, InventoryMaterials: 9, InventoryGoods: 10, ShortTermFinancialAsset: 11, ActiveValuationAdjustment: 12, PassiveValuationAdjustment: 13, Provision: 14 } as const;
export type RegisterKind = typeof RegisterKind[keyof typeof RegisterKind];
export const StatementItem = { GoodsSales: 1, ProductsAndServices: 2, OtherIncome: 3, TotalIncome: 4, StockPurchases: 5, Services: 6, Wages: 7, InsuranceAndContributions: 8, SocialFundExpense: 9, OtherExpense: 10, TotalExpense: 11, IncomeLessExpense: 12, IntangibleAssets: 13, TangibleAssets: 14, FinancialAssets: 15, Inventory: 16, Receivables: 17, Cash: 18, BankBalances: 19, CashEquivalents: 20, TransfersInTransit: 21, TotalAssets: 22, Payables: 23, SocialFundLiability: 24, TotalLiabilities: 25, AssetsLessLiabilities: 26, InventoryMaterials: 27, InventoryGoods: 28, InventoryOther: 29, ShortTermFinancialAssets: 30, OtherShortTermFinancialAssets: 31, ActiveValuationAdjustment: 32, PassiveValuationAdjustment: 33, Provisions: 34, Loans: 35 } as const;
export type StatementItem = typeof StatementItem[keyof typeof StatementItem];
export const BookKind = { CashAccount: 1, Transit: 2, Receivable: 3, Payable: 4, Register: 5 } as const;
export type BookKind = typeof BookKind[keyof typeof BookKind];
export const ClosingCheckKind = { ForeignCashRevalued: 1, ForeignObligationsRevalued: 2, InventoryCounted: 3, InventoryAgrees: 4, TransitCleared: 5, OverdueReceivables: 6 } as const;
export type ClosingCheckKind = typeof ClosingCheckKind[keyof typeof ClosingCheckKind];

export type Period = {
  id: string;
  starts_on: string;
  ends_on: string;
  state: PeriodState;
  closed_at: string;
};

export type CashAccount = {
  id: string;
  name: string;
  kind: CashAccountKind;
  currency: string;
  iban: string;
  balance: string;
  balance_eur: string;
  statement_item: StatementItem | 0;
};

export type Allocation = {
  category: TaxCategory;
  amount_eur: string;
};

export type SourceRecord = {
  table_id: string;
  record_id: string;
  revision: string;
};

/** One signed change of a book item or tax category; a positive amount increases it. */
export type PostingLine = {
  target: LineTarget;
  item_id: string;
  transfer_reference: string;
  category: TaxCategory | 0;
  amount_eur: string;
  amount: string;
  quantity: string;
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
};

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
  outstanding: string;
  outstanding_eur: string;
  source: SourceRecord | null;
  classification: ObligationClass;
  statement_item: StatementItem | 0;
};

export type RegisterItem = {
  id: string;
  kind: RegisterKind;
  name: string;
  reference: string;
  description: string;
  quantity_unit: string;
  quantity: string;
  value_eur: string;
};

export type StatementLine = {
  item: StatementItem;
  amount_eur: string;
  previous_amount_eur: string;
  form_row: number;
};

export type Statements = {
  period: Period | null;
  income_and_expenses: StatementLine[];
  assets_and_liabilities: StatementLine[];
  tax_categories: Allocation[];
  cash_balance_eur: string;
  bank_balance_eur: string;
  transfers_in_transit_eur: string;
  generated_at: string;
  final: boolean;
  fingerprint: string;
};

export type WorkspaceRequest = {
  profile_name: string;
  period_id: string;
};

export type Workspace = {
  settings: Settings | null;
  comparatives: Comparatives | null;
  periods: Period[];
  cash_accounts: CashAccount[];
  postings: Posting[];
  obligations: Obligation[];
  register_items: RegisterItem[];
  inventory_counts: InventoryCount[];
};

export type BookLine = {
  book: BookKind;
  item_id: string;
  label: string;
  currency: string;
  opening: string;
  increases: string;
  decreases: string;
  closing: string;
  opening_eur: string;
  increases_eur: string;
  decreases_eur: string;
  closing_eur: string;
  quantity_unit: string;
  opening_quantity: string;
  closing_quantity: string;
  register_kind: RegisterKind | 0;
  obligation_class: ObligationClass | 0;
  counterparty: string;
  statement_item: StatementItem | 0;
};
export type BookSummary = { period: Period | null; lines: BookLine[] };
export type ClosingCheck = { kind: ClosingCheckKind; blocking: boolean; passed: boolean; items: string[] };
export type ClosingChecklist = { checks: ClosingCheck[] };
export type InventoryCountLine = { item_id: string; book_quantity: string; book_value_eur: string; counted_quantity: string; counted_value_eur: string };
export type InventoryCount = { id: string; period_id: string; counted_on: string; document_number: string; responsible: string; note: string; lines: InventoryCountLine[]; created_at: string };
export type SaveInventoryCountRequest = { profile_name: string; request_key: string; count: InventoryCount };

export type Settings = { revision: string; allow_reopening: boolean };
export type SaveSettingsRequest = { profile_name: string; settings: Settings };
export type Comparatives = { period_id: string; revision: string; previous_starts_on: string; previous_ends_on: string; source_reference: string; balances: StatementLine[]; omitted: boolean };
export type SaveComparativesRequest = { profile_name: string; comparatives: Comparatives };

export type OpenPeriodRequest = {
  profile_name: string;
  starts_on: string;
  ends_on: string;
};

export type SaveCashAccountRequest = {
  profile_name: string;
  account: CashAccount | null;
};

export type PostRequest = {
  profile_name: string;
  request_key: string;
  posting: Posting | null;
};

export type ReverseRequest = {
  profile_name: string;
  request_key: string;
  posting_id: string;
  booked_on: string;
  document_number: string;
  reason: string;
};

/** A new obligation may be recorded with the posting of its document. */
export type SaveObligationRequest = {
  profile_name: string;
  obligation: Obligation | null;
  posting: Posting | null;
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

export type SaveRegisterItemRequest = {
  profile_name: string;
  item: RegisterItem | null;
};

export type StatementsRequest = {
  profile_name: string;
  period_id: string;
};

export type ClosePeriodRequest = {
  profile_name: string;
  period_id: string;
  expected_fingerprint: string;
};

type Validator = (value: unknown) => boolean;
const text: Validator = (value) => typeof value === "string";
const id: Validator = (value) => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
const optionalId: Validator = (value) => value === "" || id(value);
const decimal: Validator = (value) => typeof value === "string" && value.length <= 64 && /^-?\d+(?:\.\d{1,28})?$/.test(value);
const optionalDecimal: Validator = (value) => value === "" || decimal(value);
const euros: Validator = (value) => decimal(value) && !/\.\d{3}/.test(value as string);
const optionalEuros: Validator = (value) => value === "" || euros(value);
const date: Validator = (value) => typeof value === "string" && isCanonicalDate(value);
const timestamp: Validator = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value);
const optionalTimestamp: Validator = (value) => value === "" || timestamp(value);
const boolean: Validator = (value) => typeof value === "boolean";
const rowNumber: Validator = (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 21;
const enumeration = (choices: Record<string, number>): Validator => (value) => typeof value === "number" && Object.values(choices).includes(value);
const array = (item: Validator): Validator => (value) => Array.isArray(value) && value.every(item);
const nullable = (item: Validator): Validator => (value) => value === null || item(value);
const object = (fields: Record<string, Validator>): Validator => (value) => !!value && typeof value === "object" && !Array.isArray(value)
  && Object.entries(fields).every(([key, validate]) => validate((value as Record<string, unknown>)[key]));
function parse<T>(value: unknown, validate: Validator): T {
  if (!validate(value)) throw new Error("Invalid single-entry accounting response");
  return value as T;
}

const validatePeriod = object({ id: id, starts_on: date, ends_on: date, state: enumeration(PeriodState), closed_at: optionalTimestamp });
export const parsePeriod = (value: unknown): Period => parse(value, validatePeriod);

const validateCashAccount = object({ id: id, name: text, kind: enumeration(CashAccountKind), currency: text, iban: text, balance: decimal, balance_eur: euros, statement_item: enumeration({ Unspecified: 0, ...StatementItem }) });
export const parseCashAccount = (value: unknown): CashAccount => parse(value, validateCashAccount);

const validateAllocation = object({ category: enumeration(TaxCategory), amount_eur: euros });
export const parseAllocation = (value: unknown): Allocation => parse(value, validateAllocation);

const validateSourceRecord = object({ table_id: id, record_id: id, revision: id });
export const parseSourceRecord = (value: unknown): SourceRecord => parse(value, validateSourceRecord);

const validatePostingLine = object({ target: enumeration(LineTarget), item_id: optionalId, transfer_reference: text, category: enumeration({ Unspecified: 0, ...TaxCategory }), amount_eur: euros, amount: optionalDecimal, quantity: optionalDecimal });
const validatePosting = object({ id: id, period_id: id, booked_on: date, document_number: text, description: text, kind: enumeration(PostingKind), lines: array(validatePostingLine), exchange_rate: optionalDecimal, exchange_rate_evidence: text, reverses_posting_id: optionalId, closes_posting_id: optionalId, source: nullable(validateSourceRecord), created_at: timestamp });
export const parsePosting = (value: unknown): Posting => parse(value, validatePosting);

const validateObligation = object({ id: id, revision: id, kind: enumeration(ObligationKind), document_number: text, counterparty: text, issued_on: date, due_on: date, description: text, currency: text, outstanding: decimal, outstanding_eur: euros, source: nullable(validateSourceRecord), classification: enumeration(ObligationClass), statement_item: enumeration({ Unspecified: 0, ...StatementItem }) });
export const parseObligation = (value: unknown): Obligation => parse(value, validateObligation);

const validateRegisterItem = object({ id: id, kind: enumeration(RegisterKind), name: text, reference: text, description: text, quantity_unit: text, quantity: decimal, value_eur: euros });
export const parseRegisterItem = (value: unknown): RegisterItem => parse(value, validateRegisterItem);

const validateStatementLine = object({ item: enumeration(StatementItem), amount_eur: euros, previous_amount_eur: optionalEuros, form_row: rowNumber });
export const parseStatementLine = (value: unknown): StatementLine => parse(value, validateStatementLine);

const validateStatements = object({ period: nullable(validatePeriod), income_and_expenses: array(validateStatementLine), assets_and_liabilities: array(validateStatementLine), tax_categories: array(validateAllocation), cash_balance_eur: euros, bank_balance_eur: euros, transfers_in_transit_eur: euros, generated_at: timestamp, final: boolean, fingerprint: text });
export const parseStatements = (value: unknown): Statements => parse(value, validateStatements);

const validateSettings = object({ revision: optionalId, allow_reopening: boolean });
export const parseSettings = (value: unknown): Settings => parse(value, validateSettings);
const validateComparatives: Validator = (value) => {
  if (!object({ period_id: id, revision: optionalId, previous_starts_on: text, previous_ends_on: text, source_reference: text, balances: array(validateStatementLine), omitted: boolean })(value)) return false;
  const input = value as Comparatives;
  return input.omitted ? input.previous_starts_on === "" && input.previous_ends_on === "" && input.balances.length === 0 : date(input.previous_starts_on) && date(input.previous_ends_on);
};
export const parseComparatives = (value: unknown): Comparatives => parse(value, validateComparatives);
const validateInventoryCount = object({ id: id, period_id: id, counted_on: date, document_number: text, responsible: text, note: text, created_at: timestamp,
  lines: array(object({ item_id: id, book_quantity: decimal, book_value_eur: euros, counted_quantity: decimal, counted_value_eur: euros })) });
export const parseInventoryCount = (value: unknown): InventoryCount => parse(value, validateInventoryCount);
const validateBookLine = object({ book: enumeration(BookKind), item_id: text, label: text, currency: text, opening: decimal, increases: decimal, decreases: decimal, closing: decimal,
  opening_eur: euros, increases_eur: euros, decreases_eur: euros, closing_eur: euros, quantity_unit: text, opening_quantity: optionalDecimal, closing_quantity: optionalDecimal,
  register_kind: enumeration({ Unspecified: 0, ...RegisterKind }), obligation_class: enumeration({ Unspecified: 0, ...ObligationClass }), counterparty: text, statement_item: enumeration({ Unspecified: 0, ...StatementItem }) });
export const parseBookSummary = (value: unknown): BookSummary => parse(value, object({ period: nullable(validatePeriod), lines: array(validateBookLine) }));
export const parseClosingChecklist = (value: unknown): ClosingChecklist => parse(value, object({ checks: array(object({ kind: enumeration(ClosingCheckKind), blocking: boolean, passed: boolean, items: array(text) })) }));
const validateWorkspace = object({ settings: nullable(validateSettings), comparatives: nullable(validateComparatives), periods: array(validatePeriod), cash_accounts: array(validateCashAccount), postings: array(validatePosting), obligations: array(validateObligation), register_items: array(validateRegisterItem), inventory_counts: array(validateInventoryCount) });
export const parseWorkspace = (value: unknown): Workspace => parse(value, validateWorkspace);

export const WorkflowOperation = { Post: 1, SaveObligation: 2, Reverse: 3 } as const;
export type WorkflowOperation = typeof WorkflowOperation[keyof typeof WorkflowOperation];
export const WorkflowField = { Period: 1, Date: 2, Document: 3, Description: 4, Kind: 5, RateEvidence: 6, OriginalPosting: 7, ObligationKind: 8, Counterparty: 9, DueDate: 10, Currency: 11, Classification: 12, StatementItem: 13 } as const;
export type WorkflowField = typeof WorkflowField[keyof typeof WorkflowField];
export type WorkflowValue = { column_id: string; constant: string };
export type WorkflowMapping = { field: WorkflowField; value: WorkflowValue | null };
/** One posting line bound to row values; lines whose amounts are empty or zero are left out. */
export type WorkflowLine = { target: LineTarget; item: WorkflowValue | null; category: TaxCategory | 0; amount_eur: WorkflowValue | null; amount: WorkflowValue | null; quantity: WorkflowValue | null; negate: boolean };
export type TableWorkflow = { table_id: string; revision: string; enabled: boolean; operation: WorkflowOperation | 0; posting_column_id: string; fields: WorkflowMapping[]; lines: WorkflowLine[] };
export type TableWorkflowRequest = { profile_name: string; table_id: string };
export type SaveTableWorkflowRequest = { profile_name: string; workflow: TableWorkflow };
export type ReopenPeriodRequest = ClosePeriodRequest & { reason: string };
export type AccountingCommand = { operation:
  | { Post: PostRequest }
  | { SaveObligation: SaveObligationRequest }
  | { Reverse: ReverseRequest }
};
export type AccountingResult = { result: { Posting: Posting } | { Obligation: Obligation } };
export type ExecuteBatchRequest = { profile_name: string; request_key: string; commands: AccountingCommand[] };
export type ExecuteBatchResponse = { results: AccountingResult[] };
const validateWorkflowValue = object({ column_id: optionalId, constant: text });
const validateTableWorkflow = object({ table_id: id, revision: optionalId, enabled: boolean, operation: enumeration({ Unspecified: 0, ...WorkflowOperation }), posting_column_id: optionalId,
  fields: array(object({ field: enumeration(WorkflowField), value: nullable(validateWorkflowValue) })),
  lines: array(object({ target: enumeration(LineTarget), item: nullable(validateWorkflowValue), category: enumeration({ Unspecified: 0, ...TaxCategory }), amount_eur: nullable(validateWorkflowValue),
    amount: nullable(validateWorkflowValue), quantity: nullable(validateWorkflowValue), negate: boolean })) });
export const parseTableWorkflow = (value: unknown): TableWorkflow => parse(value, validateTableWorkflow);
const validateResult: Validator = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (entries.length !== 1) return false;
  const [key, payload] = entries[0];
  return key === "Posting" ? validatePosting(payload) : key === "Obligation" && validateObligation(payload);
};
export const parseExecuteBatchResponse = (value: unknown): ExecuteBatchResponse => parse(value, object({ results: array(object({ result: validateResult })) }));
