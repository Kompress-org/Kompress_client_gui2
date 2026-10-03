import { EntryKind, TaxCategory, type CashAccount, type JournalEntry, type Obligation, type RegisterItem } from "./singleEntryAccounting";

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
    transfer_reference: "", reverses_entry_id: "", obligation_id: "", source: null, created_at: "" };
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
