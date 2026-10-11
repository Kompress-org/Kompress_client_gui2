import { EntryKind, TaxCategory, StatementItem, type Comparatives, type Statements, type CashAccount, type JournalEntry, type Obligation, type RegisterItem } from "./singleEntryAccounting";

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
  | { kind: "entry" }
  | { kind: "reverse"; entry: JournalEntry }
  | { kind: "obligation"; obligation?: Obligation }
  | { kind: "settle"; obligation: Obligation }
  | { kind: "revalue"; obligation: Obligation }
  | { kind: "register"; item?: RegisterItem }
  | { kind: "movement"; item: RegisterItem };

function parts(value: string): { coefficient: bigint; scale: number } {
  if (value.length > 64 || !/^-?\d+(?:\.\d{1,28})?$/.test(value)) throw new Error("Enter a decimal amount using a dot");
  const [whole, fraction = ""] = value.split(".");
  return { coefficient: BigInt(whole + fraction), scale: fraction.length };
}

function cents(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString().padStart(3, "0");
  return `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function convertedAmount(amount: string, rate: string): string {
  const left = parts(amount), right = parts(rate);
  if (right.coefficient <= 0n) throw new Error("The exchange rate must be positive");
  const numerator = left.coefficient * right.coefficient * 100n;
  const denominator = 10n ** BigInt(left.scale + right.scale);
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = magnitude / denominator + (2n * (magnitude % denominator) >= denominator ? 1n : 0n);
  return cents(numerator < 0n ? -rounded : rounded);
}

export function signedAmount(amount: string, outgoing: boolean): string {
  const parsed = parts(amount);
  if (parsed.coefficient < 0n) throw new Error("Enter the payment amount as a positive value");
  return outgoing && parsed.coefficient !== 0n ? `-${amount}` : amount;
}

export function revaluationAmount(account: CashAccount, rate: string): string {
  const target = parts(convertedAmount(account.balance, rate));
  const recorded = parts(account.balance_eur);
  if (recorded.scale > 2) throw new Error("Invalid recorded EUR balance");
  return cents(target.coefficient - recorded.coefficient * 10n ** BigInt(2 - recorded.scale));
}

export function classifyRevaluation(amount: string) {
  const parsed = parts(amount);
  return parsed.coefficient === 0n ? [] : [{ category: parsed.coefficient < 0n ? TaxCategory.OtherDeductibleExpense : TaxCategory.OtherTaxableIncome,
    amount_eur: amount.replace(/^-/, "") }];
}

export function newEntry(period: string): JournalEntry {
  return { id: "", period_id: period, booked_on: "", document_number: "", description: "", kind: EntryKind.Receipt,
    cash_account_id: "", amount: "", amount_eur: "", exchange_rate: "1", exchange_rate_evidence: "", allocations: [],
    transfer_reference: "", reverses_entry_id: "", obligation_id: "", source: null, created_at: "", closing_case: 0, closes_entry_id: "" };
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
