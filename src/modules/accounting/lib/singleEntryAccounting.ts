import type { Money } from "@/shared/utils/money";
import { isCanonicalDate } from "@/shared/temporal/temporal";
export const PeriodState = { Open: 1, Closed: 2 } as const;
export type PeriodState = typeof PeriodState[keyof typeof PeriodState];
export const CashAccountKind = { Cash: 1, Bank: 2 } as const;
export type CashAccountKind = typeof CashAccountKind[keyof typeof CashAccountKind];
export const PostingKind = { Ordinary: 1, Opening: 2, Closing: 3, Revaluation: 4, Reversal: 5 } as const;
export type PostingKind = typeof PostingKind[keyof typeof PostingKind];
export const LineTarget = { CashAccount: 1, Transit: 2, Obligation: 3, RegisterItem: 4, Category: 5 } as const;
export type LineTarget = typeof LineTarget[keyof typeof LineTarget];
export const CategoryKind = { Income: 1, Expense: 2 } as const;
export type CategoryKind = typeof CategoryKind[keyof typeof CategoryKind];
export const ObligationKind = { Receivable: 1, Payable: 2 } as const;
export type ObligationKind = typeof ObligationKind[keyof typeof ObligationKind];
export const ClassBook = { Register: 1, Receivable: 2, Payable: 3 } as const;
export type ClassBook = typeof ClassBook[keyof typeof ClassBook];
export const RevaluationMode = { Manual: 1, Automatic: 2, NotApplicable: 3 } as const;
export type RevaluationMode = typeof RevaluationMode[keyof typeof RevaluationMode];
export const RatePolicy = { Published: 1, Saved: 2 } as const;
export type RatePolicy = typeof RatePolicy[keyof typeof RatePolicy];
export const Statement = { IncomeAndExpenses: 1, AssetsAndLiabilities: 2 } as const;
export type Statement = typeof Statement[keyof typeof Statement];
export const LineSection = { Income: 1, Expense: 2, Asset: 3, Liability: 4 } as const;
export type LineSection = typeof LineSection[keyof typeof LineSection];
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
  balance: Money | null;
  balance_accounting: Money | null;
  /** The asset line the account feeds. */
  line_id: string;
  /** The liability line of an overdrawn bank account; empty when it is not used. */
  overdraft_line_id: string;
};

/** An income or expense category of the profile; without a statement line it is outside the tax base. */
export type Category = {
  id: string;
  name: string;
  kind: CategoryKind;
  line_id: string;
  archived: boolean;
  /** The revision a save is based on; empty for a new category. */
  revision: string;
};

/** A profile class of register items, receivables or payables; its items feed its statement line. */
export type BookClass = {
  id: string;
  name: string;
  book: ClassBook;
  line_id: string;
  archived: boolean;
  /** The revision a save is based on; empty for a new class. */
  revision: string;
};

/** One line of a total, added or subtracted. */
export type FormLinePart = { line_id: string; subtract: boolean };

/** A line of the profile's statement form: a detail line has a section and collects items; a total has parts. */
export type FormLine = {
  id: string;
  revision: string;
  statement: Statement;
  form_row: number;
  label: string;
  section: LineSection | 0;
  parts: FormLinePart[];
  archived: boolean;
};

/** How a foreign cash account or the obligations of a class are valued at the closing rate; it names one of the two. */
export type RevaluationRule = {
  id: string;
  revision: string;
  cash_account_id: string;
  class_id: string;
  mode: RevaluationMode;
  /** Why the items keep their recorded valuation; only when not applicable. */
  reason: string;
  /** Rate selection; only for automatic valuation. */
  rate_policy: RatePolicy | 0;
  rate_source: string;
  /** Where a cash exchange difference goes. */
  gain_category_id: string;
  loss_category_id: string;
};

/** A category's period total, with the category as it was when the statement was produced. */
export type CategoryTotal = {
  category_id: string;
  name: string;
  kind: CategoryKind;
  line_id: string;
  amount_accounting: Money | null;
};

export type SourceRecord = {
  table_id: string;
  record_id: string;
  revision: string;
};

/** One signed change of a book item or category; a positive amount increases it. */
export type PostingLine = {
  target: LineTarget;
  item_id: string;
  transfer_reference: string;
  category_id: string;
  amount_accounting: Money | null;
  amount: Money | null;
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
  outstanding: Money | null;
  outstanding_accounting: Money | null;
  source: SourceRecord | null;
  class_id: string;
  /** Empty follows the class's statement line. */
  line_id: string;
};

export type RegisterItem = {
  id: string;
  class_id: string;
  name: string;
  reference: string;
  description: string;
  quantity_unit: string;
  quantity: string;
  value_accounting: Money | null;
};

/** A line of a produced statement, carrying the label and position it had on the form. */
export type StatementLine = {
  line_id: string;
  label: string;
  total: boolean;
  amount_accounting: Money | null;
  previous_amount_accounting: Money | null;
  form_row: number;
};

export type Statements = {
  period: Period | null;
  income_and_expenses: StatementLine[];
  assets_and_liabilities: StatementLine[];
  categories: CategoryTotal[];
  cash_balance_accounting: Money | null;
  bank_balance_accounting: Money | null;
  transfers_in_transit_accounting: Money | null;
  generated_at: string;
  final: boolean;
  fingerprint: string;
  /** The profile accounting currency of the statement amounts. */
  accounting_currency: string;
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
  categories: Category[];
  classes: BookClass[];
  revaluation_rules: RevaluationRule[];
  form_lines: FormLine[];
  /** The profile accounting currency of every accounting value. */
  accounting_currency: string;
};

export type BookLine = {
  book: BookKind;
  item_id: string;
  label: string;
  currency: string;
  opening: Money | null;
  increases: Money | null;
  decreases: Money | null;
  closing: Money | null;
  opening_accounting: Money | null;
  increases_accounting: Money | null;
  decreases_accounting: Money | null;
  closing_accounting: Money | null;
  quantity_unit: string;
  opening_quantity: string;
  closing_quantity: string;
  class_id: string;
  counterparty: string;
  line_id: string;
};
export type BookSummary = { period: Period | null; lines: BookLine[]; accounting_currency: string };
export type ClosingCheck = { kind: ClosingCheckKind; blocking: boolean; passed: boolean; items: string[] };
export type WaitingRecord = { table_name: string; record_id: string; column_name: string; basis_date: string; reason: string };
export type ClosingChecklist = { checks: ClosingCheck[]; waiting_records: WaitingRecord[] };
export type InventoryCountLine = { item_id: string; book_quantity: string; book_value_accounting: Money | null; counted_quantity: string; counted_value_accounting: Money | null };
export type InventoryCount = { id: string; period_id: string; counted_on: string; document_number: string; responsible: string; note: string; lines: InventoryCountLine[]; created_at: string };
export type SaveInventoryCountRequest = { profile_name: string; request_key: string; count: InventoryCount };

/** `transit_line_id` is the asset line of money in transit. */
export type Settings = { revision: string; allow_reopening: boolean; transit_line_id: string };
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

export type SaveCategoryRequest = {
  profile_name: string;
  category: Category | null;
};

export type SaveBookClassRequest = {
  profile_name: string;
  book_class: BookClass | null;
};

export type SaveFormLineRequest = {
  profile_name: string;
  line: FormLine | null;
};

export type SaveRevaluationRuleRequest = {
  profile_name: string;
  rule: RevaluationRule | null;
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
const currencyCode: Validator = (value) => typeof value === "string" && /^[A-Z]{3}$/.test(value);
const date: Validator = (value) => typeof value === "string" && isCanonicalDate(value);
const timestamp: Validator = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value);
const optionalTimestamp: Validator = (value) => value === "" || timestamp(value);
const boolean: Validator = (value) => typeof value === "boolean";
const rowNumber: Validator = (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 2147483647;
const enumeration = (choices: Record<string, number>): Validator => (value) => typeof value === "number" && Object.values(choices).includes(value);
const array = (item: Validator): Validator => (value) => Array.isArray(value) && value.every(item);
const nullable = (item: Validator): Validator => (value) => value === null || item(value);
const object = (fields: Record<string, Validator>): Validator => (value) => !!value && typeof value === "object" && !Array.isArray(value)
  && Object.entries(fields).every(([key, validate]) => validate((value as Record<string, unknown>)[key]));
function parse<T>(value: unknown, validate: Validator): T {
  if (!validate(value)) throw new Error("Invalid single-entry accounting response");
  return value as T;
}

const money = nullable(object({ amount: decimal, currency: currencyCode }));

const validatePeriod = object({ id: id, starts_on: date, ends_on: date, state: enumeration(PeriodState), closed_at: optionalTimestamp });
export const parsePeriod = (value: unknown): Period => parse(value, validatePeriod);

const validateCashAccount = object({ id: id, name: text, kind: enumeration(CashAccountKind), currency: text, iban: text, balance: money, balance_accounting: money, line_id: id, overdraft_line_id: optionalId });
export const parseCashAccount = (value: unknown): CashAccount => parse(value, validateCashAccount);

const validateCategory = object({ id: id, name: text, kind: enumeration(CategoryKind), line_id: optionalId, archived: boolean, revision: id });
export const parseCategory = (value: unknown): Category => parse(value, validateCategory);

const validateBookClass = object({ id: id, name: text, book: enumeration(ClassBook), line_id: id, archived: boolean, revision: id });
export const parseBookClass = (value: unknown): BookClass => parse(value, validateBookClass);

const validateFormLine: Validator = (value) => {
  if (!object({ id: id, revision: id, statement: enumeration(Statement), form_row: rowNumber, label: text, section: enumeration({ Unspecified: 0, ...LineSection }),
    parts: array(object({ line_id: id, subtract: boolean })), archived: boolean })(value)) return false;
  const line = value as FormLine;
  return (line.section === 0) === (line.parts.length > 0);
};
export const parseFormLine = (value: unknown): FormLine => parse(value, validateFormLine);

const validateRevaluationRule: Validator = (value) => {
  if (!object({ id: id, revision: id, cash_account_id: optionalId, class_id: optionalId, mode: enumeration(RevaluationMode), reason: text,
    rate_policy: enumeration({ Unspecified: 0, ...RatePolicy }), rate_source: text, gain_category_id: optionalId, loss_category_id: optionalId })(value)) return false;
  const rule = value as RevaluationRule;
  return (rule.cash_account_id === "") !== (rule.class_id === "");
};
export const parseRevaluationRule = (value: unknown): RevaluationRule => parse(value, validateRevaluationRule);

const validateCategoryTotal = object({ category_id: id, name: text, kind: enumeration(CategoryKind), line_id: optionalId, amount_accounting: money });

const validateSourceRecord = object({ table_id: id, record_id: id, revision: id });
export const parseSourceRecord = (value: unknown): SourceRecord => parse(value, validateSourceRecord);

const validatePostingLine = object({ target: enumeration(LineTarget), item_id: optionalId, transfer_reference: text, category_id: optionalId, amount_accounting: money, amount: money, quantity: optionalDecimal });
const validatePosting = object({ id: id, period_id: id, booked_on: date, document_number: text, description: text, kind: enumeration(PostingKind), lines: array(validatePostingLine), exchange_rate: optionalDecimal, exchange_rate_evidence: text, reverses_posting_id: optionalId, closes_posting_id: optionalId, source: nullable(validateSourceRecord), created_at: timestamp });
export const parsePosting = (value: unknown): Posting => parse(value, validatePosting);

const validateObligation = object({ id: id, revision: id, kind: enumeration(ObligationKind), document_number: text, counterparty: text, issued_on: date, due_on: date, description: text, currency: text, outstanding: money, outstanding_accounting: money, source: nullable(validateSourceRecord), class_id: id, line_id: optionalId });
export const parseObligation = (value: unknown): Obligation => parse(value, validateObligation);

const validateRegisterItem = object({ id: id, class_id: id, name: text, reference: text, description: text, quantity_unit: text, quantity: decimal, value_accounting: money });
export const parseRegisterItem = (value: unknown): RegisterItem => parse(value, validateRegisterItem);

const validateStatementLine = object({ line_id: id, label: text, total: boolean, amount_accounting: money, previous_amount_accounting: money, form_row: rowNumber });
export const parseStatementLine = (value: unknown): StatementLine => parse(value, validateStatementLine);

const validateStatements = object({ period: nullable(validatePeriod), income_and_expenses: array(validateStatementLine), assets_and_liabilities: array(validateStatementLine), categories: array(validateCategoryTotal), cash_balance_accounting: money, bank_balance_accounting: money, transfers_in_transit_accounting: money, generated_at: timestamp, final: boolean, fingerprint: text, accounting_currency: currencyCode });
export const parseStatements = (value: unknown): Statements => parse(value, validateStatements);

const validateSettings = object({ revision: optionalId, allow_reopening: boolean, transit_line_id: optionalId });
export const parseSettings = (value: unknown): Settings => parse(value, validateSettings);
const validateComparatives: Validator = (value) => {
  if (!object({ period_id: id, revision: optionalId, previous_starts_on: text, previous_ends_on: text, source_reference: text, balances: array(validateStatementLine), omitted: boolean })(value)) return false;
  const input = value as Comparatives;
  return input.omitted ? input.previous_starts_on === "" && input.previous_ends_on === "" && input.balances.length === 0 : date(input.previous_starts_on) && date(input.previous_ends_on);
};
export const parseComparatives = (value: unknown): Comparatives => parse(value, validateComparatives);
const validateInventoryCount = object({ id: id, period_id: id, counted_on: date, document_number: text, responsible: text, note: text, created_at: timestamp,
  lines: array(object({ item_id: id, book_quantity: decimal, book_value_accounting: money, counted_quantity: decimal, counted_value_accounting: money })) });
export const parseInventoryCount = (value: unknown): InventoryCount => parse(value, validateInventoryCount);
const validateBookLine = object({ book: enumeration(BookKind), item_id: text, label: text, currency: text, opening: money, increases: money, decreases: money, closing: money,
  opening_accounting: money, increases_accounting: money, decreases_accounting: money, closing_accounting: money, quantity_unit: text, opening_quantity: optionalDecimal, closing_quantity: optionalDecimal,
  class_id: optionalId, counterparty: text, line_id: optionalId });
export const parseBookSummary = (value: unknown): BookSummary => parse(value, object({ period: nullable(validatePeriod), lines: array(validateBookLine), accounting_currency: currencyCode }));
export const parseClosingChecklist = (value: unknown): ClosingChecklist => parse(value, object({
  checks: array(object({ kind: enumeration(ClosingCheckKind), blocking: boolean, passed: boolean, items: array(text) })),
  waiting_records: array(object({
    table_name: text, record_id: value => value === "0" || id(value),
    column_name: text, basis_date: value => value === "" || date(value), reason: text,
  })),
}));
const validateWorkspace = object({ settings: nullable(validateSettings), comparatives: nullable(validateComparatives), periods: array(validatePeriod), cash_accounts: array(validateCashAccount), postings: array(validatePosting), obligations: array(validateObligation), register_items: array(validateRegisterItem), inventory_counts: array(validateInventoryCount), categories: array(validateCategory),
  classes: array(validateBookClass), revaluation_rules: array(validateRevaluationRule), form_lines: array(validateFormLine), accounting_currency: currencyCode });
export const parseWorkspace = (value: unknown): Workspace => parse(value, validateWorkspace);

export const WorkflowOperation = { Post: 1, SaveObligation: 2, Reverse: 3 } as const;
export type WorkflowOperation = typeof WorkflowOperation[keyof typeof WorkflowOperation];
export const WorkflowField = { Period: 1, Date: 2, Document: 3, Description: 4, Kind: 5, RateEvidence: 6, OriginalPosting: 7, ObligationKind: 8, Counterparty: 9, DueDate: 10, Currency: 11, Classification: 12, StatementLine: 13, IssueDate: 14 } as const;
export type WorkflowField = typeof WorkflowField[keyof typeof WorkflowField];
export type WorkflowValue = { column_id: string; constant: string };
export type WorkflowMapping = { field: WorkflowField; value: WorkflowValue | null };
/** One posting line bound to row values; lines whose amounts are empty or zero are left out. */
export type WorkflowLine = { target: LineTarget; item: WorkflowValue | null; category_id: string; amount_accounting: WorkflowValue | null; amount: WorkflowValue | null; quantity: WorkflowValue | null; negate: boolean };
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
  lines: array(object({ target: enumeration(LineTarget), item: nullable(validateWorkflowValue), category_id: optionalId, amount_accounting: nullable(validateWorkflowValue),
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
