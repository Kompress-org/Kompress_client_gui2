export type Money = { amount: string; currency: string };

/** The amount the server sent, already padded to its currency; empty when there is none. */
export function amountOf(money: Money | null | undefined): string {
  return money?.amount ?? "";
}

/**
 * The amount of a document that did not go through our server, padded to the decimals of its currency as `money_text` of the server does.
 * It never rounds, and what is no number stays as it was written.
 */
export function writtenAmount({ amount, currency }: Money): string {
  const parts = /^([+-]?\d+)(?:\.(\d*))?$/.exec(amount);
  if (!parts || !/^[A-Z]{3}$/.test(currency)) return amount;
  const decimals = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 0;
  const fraction = (parts[2] ?? "").replace(/0+$/, "").padEnd(decimals, "0");
  return fraction ? `${parts[1]}.${fraction}` : parts[1];
}

/** An entered amount in the currency of the item it belongs to; blank text sends no amount. */
export function moneyIn(amount: string, currency: string): Money | null {
  const trimmed = amount.trim();
  return trimmed ? { amount: trimmed, currency } : null;
}
