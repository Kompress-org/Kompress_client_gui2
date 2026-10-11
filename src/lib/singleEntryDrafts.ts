import { CategoryKind, ClassBook, LineTarget, StatementItem, type BookClass, type Category, type Comparatives, type Statements, type CashAccount, type Obligation, type Posting, type PostingKind, type PostingLine, type RegisterItem, type RevaluationRule, type Workspace } from "./singleEntryAccounting";

export const comparativeItems = [StatementItem.IntangibleAssets, StatementItem.TangibleAssets, StatementItem.FinancialAssets,
  StatementItem.InventoryMaterials, StatementItem.InventoryGoods, StatementItem.InventoryOther, StatementItem.Receivables,
  StatementItem.Cash, StatementItem.BankBalances, StatementItem.OtherShortTermFinancialAssets, StatementItem.TransfersInTransit,
  StatementItem.ActiveValuationAdjustment, StatementItem.Provisions, StatementItem.Payables, StatementItem.Loans, StatementItem.PassiveValuationAdjustment];

export function importedComparatives(current: Comparatives, statement: Statements, profile: string): Comparatives {
  if (!statement.final || !statement.period) throw new Error("Choose a closed statement for comparative balances");
  return { ...current, omitted: false, previous_starts_on: statement.period.starts_on, previous_ends_on: statement.period.ends_on,
    source_reference: `${profile} / ${statement.period.starts_on} – ${statement.period.ends_on}`,
    balances: statement.assets_and_liabilities.filter(line => comparativeItems.includes(line.item)).map(line => ({ ...line, previous_amount_eur: "" })) };
}

export function preparedComparatives(draft: Comparatives): Comparatives {
  if (draft.omitted) return { ...draft, previous_starts_on: "", previous_ends_on: "", balances: [] };
  return { ...draft, balances: comparativeItems.map(item => ({ item, amount_eur: draft.balances.find(line => line.item === item)?.amount_eur ?? "0", form_row: 0, previous_amount_eur: "" })) };
}

export type BookEditor =
  | { kind: "period" }
  | { kind: "account"; account?: CashAccount }
  | { kind: "category"; category?: Category }
  | { kind: "class"; bookClass?: BookClass }
  | { kind: "rule"; rule?: RevaluationRule; cash_account_id: string; class_id: string; label: string }
  | { kind: "posting"; lines?: PostingLine[] }
  | { kind: "reverse"; posting: Posting }
  | { kind: "obligation"; obligation?: Obligation }
  | { kind: "revalue"; target: typeof LineTarget.CashAccount | typeof LineTarget.Obligation; id: string; label: string }
  | { kind: "register"; item?: RegisterItem };

function parts(value: string): { coefficient: bigint; scale: number } {
  if (value.length > 64 || !/^-?\d+(?:\.\d{1,28})?$/.test(value)) throw new Error("Enter a decimal amount using a dot");
  const [whole, fraction = ""] = value.split(".");
  return { coefficient: BigInt(whole + fraction), scale: fraction.length };
}

function cents(value: string): bigint {
  const parsed = parts(value);
  if (parsed.scale > 2) throw new Error("Enter at most two decimal places in EUR");
  return parsed.coefficient * 10n ** BigInt(2 - parsed.scale);
}

function euros(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString().padStart(3, "0");
  return `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`.replace(/\.00$/, "");
}

/** Money change less income plus expense in EUR; zero when an ordinary posting is fully classified.
 * A line without a known category classifies nothing. */
export function unclassified(lines: PostingLine[], categories: Category[]): string {
  let difference = 0n;
  for (const line of lines) {
    const amount = line.amount_eur ? cents(line.amount_eur) : 0n;
    const kind = line.target === LineTarget.Category ? categories.find(category => category.id === line.category_id)?.kind : undefined;
    if (line.target === LineTarget.CashAccount || line.target === LineTarget.Transit) difference += amount;
    else if (kind === CategoryKind.Income) difference -= amount;
    else if (kind === CategoryKind.Expense) difference += amount;
  }
  return euros(difference);
}

/** The categories offered as a starting set, named by `single-entry-default-category-N` in the user's language.
 * The profile owns them once created; the server knows no preset. */
export const standardCategories: { label: string; kind: CategoryKind; statement_item: StatementItem | 0 }[] = [
  { label: "single-entry-default-category-1", kind: CategoryKind.Income, statement_item: StatementItem.GoodsSales },
  { label: "single-entry-default-category-2", kind: CategoryKind.Income, statement_item: StatementItem.ProductsAndServices },
  { label: "single-entry-default-category-3", kind: CategoryKind.Income, statement_item: StatementItem.OtherIncome },
  { label: "single-entry-default-category-4", kind: CategoryKind.Expense, statement_item: StatementItem.StockPurchases },
  { label: "single-entry-default-category-5", kind: CategoryKind.Expense, statement_item: StatementItem.Services },
  { label: "single-entry-default-category-6", kind: CategoryKind.Expense, statement_item: StatementItem.Wages },
  { label: "single-entry-default-category-7", kind: CategoryKind.Expense, statement_item: StatementItem.InsuranceAndContributions },
  { label: "single-entry-default-category-8", kind: CategoryKind.Expense, statement_item: StatementItem.SocialFundExpense },
  { label: "single-entry-default-category-9", kind: CategoryKind.Expense, statement_item: StatementItem.OtherExpense },
  { label: "single-entry-default-category-10", kind: CategoryKind.Income, statement_item: 0 },
  { label: "single-entry-default-category-11", kind: CategoryKind.Expense, statement_item: 0 },
];

/** Statement lines an income or expense category may feed; mirrors the server's validation. */
export const categoryStatementItems: Record<CategoryKind, StatementItem[]> = {
  [CategoryKind.Income]: [StatementItem.GoodsSales, StatementItem.ProductsAndServices, StatementItem.OtherIncome],
  [CategoryKind.Expense]: [StatementItem.StockPurchases, StatementItem.Services, StatementItem.Wages, StatementItem.InsuranceAndContributions,
    StatementItem.SocialFundExpense, StatementItem.OtherExpense],
};

/** Statement lines a class of each book may feed; mirrors the server's validation. */
export const classStatementItems: Record<ClassBook, StatementItem[]> = {
  [ClassBook.Register]: [StatementItem.TangibleAssets, StatementItem.IntangibleAssets, StatementItem.FinancialAssets, StatementItem.InventoryMaterials,
    StatementItem.InventoryGoods, StatementItem.InventoryOther, StatementItem.Cash, StatementItem.OtherShortTermFinancialAssets, StatementItem.Receivables,
    StatementItem.Payables, StatementItem.ActiveValuationAdjustment, StatementItem.PassiveValuationAdjustment, StatementItem.Provisions],
  [ClassBook.Receivable]: [StatementItem.Receivables, StatementItem.FinancialAssets, StatementItem.OtherShortTermFinancialAssets],
  [ClassBook.Payable]: [StatementItem.Payables, StatementItem.Loans],
};

/** The classes offered as a starting set, named by `single-entry-default-class-N` in the user's language.
 * Advances are settled by delivery, so their classes come with a rule that keeps their recorded valuation. */
export const standardClasses: { label: string; book: ClassBook; statement_item: StatementItem; advance?: true }[] = [
  { label: "single-entry-default-class-1", book: ClassBook.Register, statement_item: StatementItem.TangibleAssets },
  { label: "single-entry-default-class-2", book: ClassBook.Register, statement_item: StatementItem.IntangibleAssets },
  { label: "single-entry-default-class-3", book: ClassBook.Register, statement_item: StatementItem.FinancialAssets },
  { label: "single-entry-default-class-4", book: ClassBook.Register, statement_item: StatementItem.InventoryMaterials },
  { label: "single-entry-default-class-5", book: ClassBook.Register, statement_item: StatementItem.InventoryGoods },
  { label: "single-entry-default-class-6", book: ClassBook.Register, statement_item: StatementItem.InventoryOther },
  { label: "single-entry-default-class-7", book: ClassBook.Register, statement_item: StatementItem.Cash },
  { label: "single-entry-default-class-8", book: ClassBook.Register, statement_item: StatementItem.OtherShortTermFinancialAssets },
  { label: "single-entry-default-class-9", book: ClassBook.Register, statement_item: StatementItem.Payables },
  { label: "single-entry-default-class-10", book: ClassBook.Register, statement_item: StatementItem.Receivables },
  { label: "single-entry-default-class-11", book: ClassBook.Register, statement_item: StatementItem.Payables },
  { label: "single-entry-default-class-12", book: ClassBook.Register, statement_item: StatementItem.ActiveValuationAdjustment },
  { label: "single-entry-default-class-13", book: ClassBook.Register, statement_item: StatementItem.PassiveValuationAdjustment },
  { label: "single-entry-default-class-14", book: ClassBook.Register, statement_item: StatementItem.Provisions },
  { label: "single-entry-default-class-15", book: ClassBook.Receivable, statement_item: StatementItem.Receivables },
  { label: "single-entry-default-class-16", book: ClassBook.Receivable, statement_item: StatementItem.OtherShortTermFinancialAssets },
  { label: "single-entry-default-class-17", book: ClassBook.Receivable, statement_item: StatementItem.Receivables, advance: true },
  { label: "single-entry-default-class-18", book: ClassBook.Receivable, statement_item: StatementItem.Receivables },
  { label: "single-entry-default-class-19", book: ClassBook.Payable, statement_item: StatementItem.Payables },
  { label: "single-entry-default-class-20", book: ClassBook.Payable, statement_item: StatementItem.Loans },
  { label: "single-entry-default-class-21", book: ClassBook.Payable, statement_item: StatementItem.Payables, advance: true },
  { label: "single-entry-default-class-22", book: ClassBook.Payable, statement_item: StatementItem.Payables },
  { label: "single-entry-default-class-23", book: ClassBook.Payable, statement_item: StatementItem.Payables },
  { label: "single-entry-default-class-24", book: ClassBook.Payable, statement_item: StatementItem.Payables },
];

/** The revaluation rule of a foreign cash account or a receivable or payable class, if it has one. */
export function revaluationRule(workspace: Workspace, target: { cash_account_id?: string; class_id?: string }): RevaluationRule | undefined {
  return workspace.revaluation_rules.find(rule => target.cash_account_id ? rule.cash_account_id === target.cash_account_id : !!target.class_id && rule.class_id === target.class_id);
}

/** The currency of a line's book item; categories, transit and registers are kept in EUR.
 * An obligation line without an item refers to the obligation being saved, in `newObligation`. */
export function lineCurrency(line: PostingLine, workspace: Workspace, newObligation?: string): string {
  if (line.target === LineTarget.CashAccount) return workspace.cash_accounts.find(account => account.id === line.item_id)?.currency ?? "EUR";
  if (line.target === LineTarget.Obligation && !line.item_id && newObligation) return newObligation;
  if (line.target === LineTarget.Obligation) return workspace.obligations.find(obligation => obligation.id === line.item_id)?.currency ?? "EUR";
  return "EUR";
}

export function newLine(target: LineTarget): PostingLine {
  return { target, item_id: "", transfer_reference: "", category_id: "", amount_eur: "", amount: "", quantity: "" };
}

export function newPosting(period: string, kind: PostingKind, lines: PostingLine[]): Posting {
  return { id: "", period_id: period, booked_on: "", document_number: "", description: "", kind, lines, exchange_rate: "", exchange_rate_evidence: "",
    reverses_posting_id: "", closes_posting_id: "", source: null, created_at: "" };
}

export function selectedChoice<T extends number>(value: string, choices: Record<string, T>): T {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || !Object.values(choices).includes(parsed as T)) throw new Error("Choose an available option");
  return parsed as T;
}

export function retryKey(previous: { body: string; key: string } | null, body: unknown, create: () => string = () => crypto.randomUUID()) {
  const encoded = JSON.stringify(body);
  return previous?.body === encoded ? previous : { body: encoded, key: create() };
}
