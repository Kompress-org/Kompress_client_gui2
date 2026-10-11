import { LineTarget, TaxCategory, StatementItem, type Comparatives, type Statements, type CashAccount, type Obligation, type Posting, type PostingKind, type PostingLine, type RegisterItem, type Workspace } from "./singleEntryAccounting";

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

const income: number[] = [TaxCategory.GoodsSales, TaxCategory.ProductsAndServices, TaxCategory.OtherTaxableIncome, TaxCategory.NonTaxableIncome];

/** Money change less income plus expense in EUR; zero when an ordinary posting is fully classified. */
export function unclassified(lines: PostingLine[]): string {
  let difference = 0n;
  for (const line of lines) {
    const amount = line.amount_eur ? cents(line.amount_eur) : 0n;
    if (line.target === LineTarget.CashAccount || line.target === LineTarget.Transit) difference += amount;
    else if (line.target === LineTarget.TaxCategory) difference += income.includes(line.category) ? -amount : amount;
  }
  return euros(difference);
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
  return { target, item_id: "", transfer_reference: "", category: target === LineTarget.TaxCategory ? TaxCategory.ProductsAndServices : 0, amount_eur: "", amount: "", quantity: "" };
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
