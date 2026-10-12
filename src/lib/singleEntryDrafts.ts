import { CategoryKind, ClassBook, LineSection, LineTarget, Statement, type BookClass, type Category, type Comparatives, type FormLine, type Statements, type CashAccount, type Obligation, type Posting, type PostingKind, type PostingLine, type RegisterItem, type RevaluationRule, type Workspace } from "./singleEntryAccounting";

/** The current detail lines of the statement of assets and liabilities, in form order; comparative balances are entered for these. */
export function comparativeLines(lines: FormLine[]): FormLine[] {
  return lines.filter(line => !line.archived && line.statement === Statement.AssetsAndLiabilities && line.section !== 0).sort((a, b) => a.form_row - b.form_row);
}

/** Balances of another profile's closed statement, matched to this profile's lines by label. Totals are calculated again;
 * a nonzero balance without a matching line is not silently dropped. The statement must be in this profile's `currency`. */
export function importedComparatives(current: Comparatives, statement: Statements, profile: string, lines: FormLine[], currency: string): Comparatives {
  if (!statement.final || !statement.period) throw new Error("Choose a closed statement for comparative balances");
  if (statement.accounting_currency !== currency) throw new Error(`The statement is in ${statement.accounting_currency}; this profile keeps its books in ${currency}`);
  const targets = comparativeLines(lines);
  const balances = [];
  for (const line of statement.assets_and_liabilities.filter(line => !line.total)) {
    const target = targets.find(value => value.label === line.label);
    if (target) balances.push({ line_id: target.id, label: target.label, total: false, amount_accounting: line.amount_accounting, form_row: target.form_row, previous_amount_accounting: "" });
    else if (!/^-?0(?:\.0+)?$/.test(line.amount_accounting)) throw new Error(`The statement line ${line.label} has no line of the same name on this profile's form`);
  }
  return { ...current, omitted: false, previous_starts_on: statement.period.starts_on, previous_ends_on: statement.period.ends_on,
    source_reference: `${profile} / ${statement.period.starts_on} – ${statement.period.ends_on}`, balances };
}

export function preparedComparatives(draft: Comparatives, lines: FormLine[]): Comparatives {
  if (draft.omitted) return { ...draft, previous_starts_on: "", previous_ends_on: "", balances: [] };
  return { ...draft, balances: comparativeLines(lines).map(line => ({ line_id: line.id, label: line.label, total: false,
    amount_accounting: draft.balances.find(value => value.line_id === line.id)?.amount_accounting ?? "0", form_row: line.form_row, previous_amount_accounting: "" })) };
}

export type BookEditor =
  | { kind: "period" }
  | { kind: "account"; account?: CashAccount }
  | { kind: "category"; category?: Category }
  | { kind: "class"; bookClass?: BookClass }
  | { kind: "line"; line?: FormLine }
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

/** The decimal places of a currency, such as 2 for EUR and 0 for JPY. */
function minorUnits(currency: string): number {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

function minor(value: string, digits: number, currency: string): bigint {
  const parsed = parts(value);
  if (parsed.scale > digits) throw new Error(`Enter at most ${digits} decimal places in ${currency}`);
  return parsed.coefficient * 10n ** BigInt(digits - parsed.scale);
}

function major(value: bigint, digits: number): string {
  const sign = value < 0n ? "-" : "";
  const text = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  if (digits === 0) return `${sign}${text}`;
  const fraction = text.slice(-digits);
  return `${sign}${text.slice(0, -digits)}${/^0+$/.test(fraction) ? "" : `.${fraction}`}`;
}

/** Money change less income plus expense in the accounting currency; zero when an ordinary posting is fully classified.
 * A line without a known category classifies nothing. */
export function unclassified(lines: PostingLine[], categories: Category[], currency: string): string {
  const digits = minorUnits(currency);
  let difference = 0n;
  for (const line of lines) {
    const amount = line.amount_accounting ? minor(line.amount_accounting, digits, currency) : 0n;
    const kind = line.target === LineTarget.Category ? categories.find(category => category.id === line.category_id)?.kind : undefined;
    if (line.target === LineTarget.CashAccount || line.target === LineTarget.Transit) difference += amount;
    else if (kind === CategoryKind.Income) difference -= amount;
    else if (kind === CategoryKind.Expense) difference += amount;
  }
  return major(difference, digits);
}

type StandardPart = { key: number; subtract: boolean };
/** A line of the standard Slovak form; `key` names it within the preset and its label is `single-entry-default-line-N`.
 * A detail line has a section; a total names the keys of its parts. */
export type StandardLine = { key: number; statement: Statement; section: LineSection | 0; parts: StandardPart[] };
const detail = (key: number, section: LineSection): StandardLine => ({ key, section, parts: [],
  statement: section === LineSection.Income || section === LineSection.Expense ? Statement.IncomeAndExpenses : Statement.AssetsAndLiabilities });
const total = (key: number, statement: Statement, parts: number[], subtracted: number[] = []): StandardLine => ({ key, statement, section: 0,
  parts: [...parts.map(key => ({ key, subtract: false })), ...subtracted.map(key => ({ key, subtract: true }))] });
const { Income, Expense, Asset, Liability } = LineSection;

/** The standard Slovak form in form order. The profile owns the lines once created; the server knows no preset. */
export const standardLines: StandardLine[] = [
  detail(1, Income), detail(2, Income), detail(3, Income), total(4, Statement.IncomeAndExpenses, [1, 2, 3]),
  detail(5, Expense), detail(6, Expense), detail(7, Expense), detail(8, Expense), detail(9, Expense), detail(10, Expense),
  total(11, Statement.IncomeAndExpenses, [5, 6, 7, 8, 9, 10]), total(12, Statement.IncomeAndExpenses, [4], [11]),
  detail(13, Asset), detail(14, Asset), detail(15, Asset), total(16, Statement.AssetsAndLiabilities, [27, 28, 29]),
  detail(27, Asset), detail(28, Asset), detail(29, Asset), detail(17, Asset), total(30, Statement.AssetsAndLiabilities, [18, 19, 31]),
  detail(18, Asset), detail(19, Asset), detail(31, Asset), detail(21, Asset), detail(32, Asset),
  total(22, Statement.AssetsAndLiabilities, [13, 14, 15, 16, 17, 30, 21, 32]),
  detail(34, Liability), detail(23, Liability), detail(35, Liability), detail(33, Liability),
  total(25, Statement.AssetsAndLiabilities, [34, 23, 35, 33]), total(26, Statement.AssetsAndLiabilities, [22], [25]),
];
export const standardLineLabel = (key: number) => `single-entry-default-line-${key}`;
/** Standard lines of money in transit, cash, bank balances and bank overdrafts. */
export const standardTransitLine = 21;
export const standardCashLine = 18;
export const standardBankLine = 19;
export const standardOverdraftLine = 35;

/** The current line a standard line was created as, found by its statement and its label in the user's language. */
export function standardLineId(lines: FormLine[], key: number, label: (key: number) => string): string | undefined {
  const value = standardLines.find(line => line.key === key);
  return value && lines.find(line => !line.archived && line.statement === value.statement && line.label === label(key))?.id;
}

/** Creates the standard lines the form lacks, parts before the totals that add them, placed after the current lines of
 * each statement in standard order. Returns the line of every standard key. */
export async function addStandardLines(lines: FormLine[], label: (key: number) => string, save: (line: FormLine) => Promise<FormLine>): Promise<Map<number, string>> {
  const ids = new Map<number, string>();
  for (const value of standardLines) {
    const id = standardLineId(lines, value.key, label);
    if (id) ids.set(value.key, id);
  }
  const base = new Map([Statement.IncomeAndExpenses, Statement.AssetsAndLiabilities].map(statement =>
    [statement, Math.max(0, ...lines.filter(line => !line.archived && line.statement === statement).map(line => line.form_row))]));
  const position = (value: StandardLine) => standardLines.filter(line => line.statement === value.statement).indexOf(value) + 1;
  let pending = standardLines.filter(value => !ids.has(value.key));
  while (pending.length > 0) {
    const ready = pending.filter(value => value.parts.every(part => ids.has(part.key)));
    if (ready.length === 0) throw new Error("The standard form names a line it does not define");
    for (const value of ready) {
      const saved = await save({ id: "", revision: "", statement: value.statement, form_row: base.get(value.statement)! + position(value), label: label(value.key),
        section: value.section, parts: value.parts.map(part => ({ line_id: ids.get(part.key)!, subtract: part.subtract })), archived: false });
      ids.set(value.key, saved.id);
    }
    pending = pending.filter(value => !ready.includes(value));
  }
  return ids;
}

/** The categories offered as a starting set, named by `single-entry-default-category-N` in the user's language.
 * They feed standard lines by key; zero keeps a category outside the tax base. */
export const standardCategories: { label: string; kind: CategoryKind; line: number }[] = [
  { label: "single-entry-default-category-1", kind: CategoryKind.Income, line: 1 },
  { label: "single-entry-default-category-2", kind: CategoryKind.Income, line: 2 },
  { label: "single-entry-default-category-3", kind: CategoryKind.Income, line: 3 },
  { label: "single-entry-default-category-4", kind: CategoryKind.Expense, line: 5 },
  { label: "single-entry-default-category-5", kind: CategoryKind.Expense, line: 6 },
  { label: "single-entry-default-category-6", kind: CategoryKind.Expense, line: 7 },
  { label: "single-entry-default-category-7", kind: CategoryKind.Expense, line: 8 },
  { label: "single-entry-default-category-8", kind: CategoryKind.Expense, line: 9 },
  { label: "single-entry-default-category-9", kind: CategoryKind.Expense, line: 10 },
  { label: "single-entry-default-category-10", kind: CategoryKind.Income, line: 0 },
  { label: "single-entry-default-category-11", kind: CategoryKind.Expense, line: 0 },
];

/** Sections whose lines an income or expense category may feed; mirrors the server's validation. */
export const categorySections: Record<CategoryKind, LineSection[]> = {
  [CategoryKind.Income]: [LineSection.Income],
  [CategoryKind.Expense]: [LineSection.Expense],
};

/** Sections whose lines the items of a class may feed; mirrors the server's validation. */
export const classSections: Record<ClassBook, LineSection[]> = {
  [ClassBook.Register]: [LineSection.Asset, LineSection.Liability],
  [ClassBook.Receivable]: [LineSection.Asset],
  [ClassBook.Payable]: [LineSection.Liability],
};

/** Current detail lines of the sections; an archived line stays selectable only where it is already chosen. */
export function sectionLines(lines: FormLine[], sections: LineSection[], current = ""): FormLine[] {
  return lines.filter(line => sections.includes(line.section as LineSection) && (!line.archived || line.id === current)).sort((a, b) => a.statement - b.statement || a.form_row - b.form_row);
}

/** The classes offered as a starting set, named by `single-entry-default-class-N` in the user's language.
 * Advances are settled by delivery, so their classes come with a rule that keeps their recorded valuation. */
export const standardClasses: { label: string; book: ClassBook; line: number; advance?: true }[] = [
  { label: "single-entry-default-class-1", book: ClassBook.Register, line: 14 },
  { label: "single-entry-default-class-2", book: ClassBook.Register, line: 13 },
  { label: "single-entry-default-class-3", book: ClassBook.Register, line: 15 },
  { label: "single-entry-default-class-4", book: ClassBook.Register, line: 27 },
  { label: "single-entry-default-class-5", book: ClassBook.Register, line: 28 },
  { label: "single-entry-default-class-6", book: ClassBook.Register, line: 29 },
  { label: "single-entry-default-class-7", book: ClassBook.Register, line: 18 },
  { label: "single-entry-default-class-8", book: ClassBook.Register, line: 31 },
  { label: "single-entry-default-class-9", book: ClassBook.Register, line: 23 },
  { label: "single-entry-default-class-10", book: ClassBook.Register, line: 17 },
  { label: "single-entry-default-class-11", book: ClassBook.Register, line: 23 },
  { label: "single-entry-default-class-12", book: ClassBook.Register, line: 32 },
  { label: "single-entry-default-class-13", book: ClassBook.Register, line: 33 },
  { label: "single-entry-default-class-14", book: ClassBook.Register, line: 34 },
  { label: "single-entry-default-class-15", book: ClassBook.Receivable, line: 17 },
  { label: "single-entry-default-class-16", book: ClassBook.Receivable, line: 31 },
  { label: "single-entry-default-class-17", book: ClassBook.Receivable, line: 17, advance: true },
  { label: "single-entry-default-class-18", book: ClassBook.Receivable, line: 17 },
  { label: "single-entry-default-class-19", book: ClassBook.Payable, line: 23 },
  { label: "single-entry-default-class-20", book: ClassBook.Payable, line: 35 },
  { label: "single-entry-default-class-21", book: ClassBook.Payable, line: 23, advance: true },
  { label: "single-entry-default-class-22", book: ClassBook.Payable, line: 23 },
  { label: "single-entry-default-class-23", book: ClassBook.Payable, line: 23 },
  { label: "single-entry-default-class-24", book: ClassBook.Payable, line: 23 },
];

/** The revaluation rule of a foreign cash account or a receivable or payable class, if it has one. */
export function revaluationRule(workspace: Workspace, target: { cash_account_id?: string; class_id?: string }): RevaluationRule | undefined {
  return workspace.revaluation_rules.find(rule => target.cash_account_id ? rule.cash_account_id === target.cash_account_id : !!target.class_id && rule.class_id === target.class_id);
}

/** The currency of a line's book item; categories, transit and registers are kept in the accounting currency.
 * An obligation line without an item refers to the obligation being saved, in `newObligation`. */
export function lineCurrency(line: PostingLine, workspace: Workspace, newObligation?: string): string {
  if (line.target === LineTarget.CashAccount) return workspace.cash_accounts.find(account => account.id === line.item_id)?.currency ?? workspace.accounting_currency;
  if (line.target === LineTarget.Obligation && !line.item_id && newObligation) return newObligation;
  if (line.target === LineTarget.Obligation) return workspace.obligations.find(obligation => obligation.id === line.item_id)?.currency ?? workspace.accounting_currency;
  return workspace.accounting_currency;
}

export function newLine(target: LineTarget): PostingLine {
  return { target, item_id: "", transfer_reference: "", category_id: "", amount_accounting: "", amount: "", quantity: "" };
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
