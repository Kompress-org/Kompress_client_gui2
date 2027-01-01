import { ManualPrice, MissingPrice, type ManualPrice as ManualPriceValue, type MissingPrice as MissingPriceValue } from "./pricingSetup.ts";

export type PricingRules = { missing: MissingPriceValue; manual: ManualPriceValue; requireReason: boolean };

export function loosenedRules(before: PricingRules, after: PricingRules) {
  const changes: string[] = [];
  if (before.missing === MissingPrice.RequireMatch && after.missing === MissingPrice.AllowManual) changes.push("pricing-relax-missing");
  if (before.manual === ManualPrice.Forbidden && after.manual === ManualPrice.Allowed) changes.push("pricing-relax-manual");
  if (before.requireReason && !after.requireReason) changes.push("pricing-relax-reason");
  return changes;
}

const LINKS = ["source_id", "default_list_id"];
const PLAIN = [
  "name", "sale_table_id", "item_column_id", "customer_link_column_id", "customer_column_id", "quantity_column_id",
  "date_link_column_id", "date_column_id", "price_column_id",
];

/** A link cell is either the bare id or `{ id, revision }`. */
export function linkId(value: unknown): string {
  if (value !== null && typeof value === "object") return String((value as { id?: unknown }).id ?? "");
  return value == null ? "" : String(value);
}

const flag = (value: unknown) => value === true || value === "true" || value === "t";

export function policyMatches(data: Record<string, unknown>, rules: PricingRules) {
  return data.missing_price === rules.missing && data.manual_price === rules.manual
    && flag(data.require_manual_reason) === rules.requireReason;
}

/** An unchanged bare link ID keeps its old revision. Accept exactly the policy that was reviewed. */
export function bindingSave(data: Record<string, unknown>, policyRevision: string) {
  const row: Record<string, string | boolean | { id: string; revision: string }> = {
    policy_id: { id: linkId(data.policy_id), revision: policyRevision },
  };
  for (const key of PLAIN) {
    const value = data[key];
    if (value !== null && value !== undefined && String(value) !== "") row[key] = String(value);
  }
  for (const key of LINKS) {
    const id = linkId(data[key]);
    if (id) row[key] = id;
  }
  row.enabled = data.enabled === undefined ? true : flag(data.enabled);
  return row;
}

export function policySave(data: Record<string, unknown>, rules: PricingRules): Record<string, string | boolean> {
  return {
    name: String(data.name ?? ""), selection_strategy: String(data.selection_strategy ?? "customer_then_quantity"),
    missing_price: rules.missing, manual_price: rules.manual, require_manual_reason: rules.requireReason,
    rounding: String(data.rounding ?? "half_up"),
  };
}

export const rulesOf = (binding: { missing_price: number; manual_price: number; require_manual_reason: boolean }, allowManual: number, allowMissing: number): PricingRules => ({
  missing: binding.missing_price === allowMissing ? MissingPrice.AllowManual : MissingPrice.RequireMatch,
  manual: binding.manual_price === allowManual ? ManualPrice.Allowed : ManualPrice.Forbidden,
  requireReason: binding.require_manual_reason,
});
