export type Money = { amount: string; currency: string };

/** The amount the server sent, already padded to its currency; empty when there is none. */
export function amountOf(money: Money | null | undefined): string {
  return money?.amount ?? "";
}

/** An entered amount in the currency of the item it belongs to; blank text sends no amount. */
export function moneyIn(amount: string, currency: string): Money | null {
  const trimmed = amount.trim();
  return trimmed ? { amount: trimmed, currency } : null;
}
