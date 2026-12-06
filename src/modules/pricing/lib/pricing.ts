import type { Money } from "@/shared/utils/money";
import type { CurrencyConversionOptions } from "../../exchange_rates/currencyConversion.ts";
import type { CarryFields } from "../../../tables/lib/carryMappings.ts";
import { parseMoneyRounding, type MoneyRounding } from "../../../shared/utils/protocolEnums.ts";

export const PricingFieldRole = { Item: 1, Customer: 2, Quantity: 3, Date: 4, Price: 5 } as const;
export type PricingFieldRole = typeof PricingFieldRole[keyof typeof PricingFieldRole];
export const ManualPricePolicy = { Allowed: 1, Forbidden: 2 } as const;
export type ManualPricePolicy = typeof ManualPricePolicy[keyof typeof ManualPricePolicy];
export const MissingPricePolicy = { AllowManual: 1, RequireMatch: 2 } as const;
export type MissingPricePolicy = typeof MissingPricePolicy[keyof typeof MissingPricePolicy];
export const PricingOutcome = { Suggested: 1, NoMatch: 2, Incomplete: 3 } as const;
export type PricingOutcome = typeof PricingOutcome[keyof typeof PricingOutcome];
export const PricingChoiceKind = { Suggestion: 1, Manual: 2, Keep: 3 } as const;
export type PricingChoiceKind = typeof PricingChoiceKind[keyof typeof PricingChoiceKind];
export const PriceOrigin = { Rule: 1, Manual: 2, Retained: 3 } as const;
export type PriceOrigin = typeof PriceOrigin[keyof typeof PriceOrigin];

export type PricingMoney = Money;
export type PricingTable = { id: string; profile_name: string; table_name: string };
export type PricingCatalogColumn = { id: string; name: string; logical_type: string; currency: string };
export type PricingCatalogTable = PricingTable & { global: boolean; columns: PricingCatalogColumn[] };
export type PricingRecord = { table: PricingTable; row_id: string };
export type PricingField = {
  role: PricingFieldRole; column_id: string; column_name: string;
  via_column_id: string | null; via_column_name: string | null;
};
export type PricingBinding = {
  id: string; revision: string; name: string; fields: PricingField[]; currency: string;
  manual_price: ManualPricePolicy; missing_price: MissingPricePolicy;
  require_manual_reason: boolean; rounding: MoneyRounding;
};
export type PricingSource = {
  id: string; name: string; entries: PricingTable | null; list_column_name: string; assignments: PricingTable | null;
};
export type PricingSetup = { enabled: boolean; configuration_tables: PricingTable[]; sources: PricingSource[]; bindings: PricingBinding[] };
export type PricingRule = {
  customer_specific: boolean; minimum_quantity: string; list_name: string; list_revision: string;
  original_price: PricingMoney; entry: PricingRecord | null; list: PricingRecord | null;
};
export type PricingConversion = {
  provider: string; source: string; method: string; rate_date: string | null;
  target_units: string | null; source_units: string | null; reason: string;
};
export type PricePreview = {
  binding_id: string; outcome: PricingOutcome; suggested_price: PricingMoney | null; fingerprint: string;
  missing_column_ids: string[]; rule: PricingRule | null; conversion: PricingConversion | null;
};
export type PricingChoice = {
  binding_id: string; kind: PricingChoiceKind; fingerprint: string; reason: string;
  conversion_options: CurrencyConversionOptions | null;
};
export type PricingBindingConversion = { binding_id: string; options: CurrencyConversionOptions | null };
export type PricingDecision = {
  id: string; binding_id: string; price_column_id: string; sale_revision: string; origin: PriceOrigin;
  accepted_price: PricingMoney; suggested_price: PricingMoney | null; reason: string; pricing_date: string;
  quantity: string; rule: PricingRule | null; conversion: PricingConversion | null;
  created_at: string; selected_by: string; previous_decision_id: string | null;
};
export type PricingHistory = { decisions: PricingDecision[]; has_more: boolean };
export type CreatePricingTables = {
  profile_name: string; entry_table_name: string; item_table_id: string; customer_table_id: string | null;
  currency: string; assignment_table_name: string | null;
};
export type CreatedPricingTables = { tables: PricingTable[]; source_values: Record<string, string> };

function invalid(): never { throw new Error("pricing-invalid-response"); }
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}
function text(value: unknown): string { return typeof value === "string" ? value : invalid(); }
function bool(value: unknown): boolean { return typeof value === "boolean" ? value : invalid(); }
function list<T>(value: unknown, parse: (item: unknown) => T): T[] { return Array.isArray(value) ? value.map(parse) : invalid(); }
function optional<T>(value: unknown, parse: (item: unknown) => T): T | null { return value === null ? null : parse(value); }
function id(value: unknown): string {
  const result = text(value);
  return /^[1-9]\d*$/.test(result) && BigInt(result) <= 9223372036854775807n ? result : invalid();
}
function choice<T extends number>(value: unknown, allowed: Record<string, T>): T {
  return typeof value === "number" && Object.values(allowed).includes(value as T) ? value as T : invalid();
}
function currency(value: unknown): string { const result = text(value); return /^[A-Z]{3}$/.test(result) ? result : invalid(); }
function decimal(value: unknown): string { return text(value); }
function money(value: unknown): PricingMoney { const raw = object(value); return { amount: decimal(raw.amount), currency: currency(raw.currency) }; }
function table(value: unknown): PricingTable {
  const raw = object(value);
  return { id: id(raw.id), profile_name: text(raw.profile_name), table_name: text(raw.table_name) };
}
function record(value: unknown): PricingRecord { const raw = object(value); return { table: table(raw.table), row_id: id(raw.row_id) }; }
function field(value: unknown): PricingField {
  const raw = object(value);
  const result = { role: choice(raw.role, PricingFieldRole), column_id: id(raw.column_id), column_name: text(raw.column_name),
    via_column_id: optional(raw.via_column_id, id), via_column_name: optional(raw.via_column_name, text) };
  if ((result.via_column_id === null) !== (result.via_column_name === null)) invalid();
  return result;
}
function binding(value: unknown): PricingBinding {
  const raw = object(value);
  const fields = list(raw.fields, field);
  const roles = new Set(fields.map((field) => field.role));
  if (roles.size !== fields.length || [PricingFieldRole.Item, PricingFieldRole.Quantity, PricingFieldRole.Date, PricingFieldRole.Price].some((role) => !roles.has(role))) invalid();
  return { id: id(raw.id), revision: id(raw.revision), name: text(raw.name), fields, currency: currency(raw.currency),
    manual_price: choice(raw.manual_price, ManualPricePolicy), missing_price: choice(raw.missing_price, MissingPricePolicy),
    require_manual_reason: bool(raw.require_manual_reason), rounding: parseMoneyRounding(raw.rounding) };
}
function source(value: unknown): PricingSource {
  const raw = object(value);
  return { id: id(raw.id), name: text(raw.name), entries: optional(raw.entries, table),
    assignments: optional(raw.assignments, table), list_column_name: text(raw.list_column_name) };
}
function unique<T extends { id: string }>(values: T[]): T[] {
  if (new Set(values.map((value) => value.id)).size !== values.length) invalid();
  return values;
}
export function parsePricingSetup(value: unknown): PricingSetup {
  const raw = object(value);
  const result = { enabled: bool(raw.enabled), configuration_tables: unique(list(raw.configuration_tables, table)),
    sources: unique(list(raw.sources, source)), bindings: unique(list(raw.bindings, binding)) };
  if (!result.enabled && (result.configuration_tables.length || result.sources.length || result.bindings.length)) invalid();
  return result;
}
function rule(value: unknown): PricingRule {
  const raw = object(value);
  return { customer_specific: bool(raw.customer_specific), minimum_quantity: decimal(raw.minimum_quantity),
    list_name: text(raw.list_name), list_revision: id(raw.list_revision), original_price: money(raw.original_price),
    entry: optional(raw.entry, record), list: optional(raw.list, record) };
}
function conversion(value: unknown): PricingConversion {
  const raw = object(value);
  return { provider: text(raw.provider), source: text(raw.source), method: text(raw.method), reason: text(raw.reason),
    rate_date: optional(raw.rate_date, text), target_units: optional(raw.target_units, decimal), source_units: optional(raw.source_units, decimal) };
}
export function parsePricingPreview(value: unknown): PricePreview[] {
  const prices = list(object(value).prices, (value) => {
    const raw = object(value);
    const result = { binding_id: id(raw.binding_id), outcome: choice(raw.outcome, PricingOutcome),
      suggested_price: optional(raw.suggested_price, money), fingerprint: text(raw.fingerprint),
      missing_column_ids: list(raw.missing_column_ids, id), rule: optional(raw.rule, rule), conversion: optional(raw.conversion, conversion) };
    if (result.outcome === PricingOutcome.Incomplete) {
      if (result.fingerprint || !result.missing_column_ids.length || result.suggested_price || result.rule || result.conversion) invalid();
    } else {
      if (!/^[a-f0-9]{64}$/.test(result.fingerprint) || result.missing_column_ids.length) invalid();
      if (result.outcome === PricingOutcome.Suggested ? !result.suggested_price || !result.rule : result.suggested_price || result.rule || result.conversion) invalid();
    }
    return result;
  });
  if (new Set(prices.map((price) => price.binding_id)).size !== prices.length) invalid();
  return prices;
}
export function parsePricingHistory(value: unknown): PricingHistory {
  const raw = object(value);
  return { has_more: bool(raw.has_more), decisions: unique(list(raw.decisions, (value) => {
    const item = object(value);
    return { id: id(item.id), binding_id: id(item.binding_id), price_column_id: id(item.price_column_id), sale_revision: id(item.sale_revision),
      origin: choice(item.origin, PriceOrigin), accepted_price: money(item.accepted_price), suggested_price: optional(item.suggested_price, money),
      reason: text(item.reason), pricing_date: text(item.pricing_date), quantity: decimal(item.quantity), rule: optional(item.rule, rule),
      conversion: optional(item.conversion, conversion), created_at: text(item.created_at), selected_by: text(item.selected_by),
      previous_decision_id: optional(item.previous_decision_id, id) };
  })) };
}
export function parseCreatedPricingTables(value: unknown): CreatedPricingTables {
  const raw = object(value);
  const source_values = Object.fromEntries(Object.entries(object(raw.source_values)).map(([key, value]) => [key, text(value)]));
  return { tables: unique(list(raw.tables, table)), source_values };
}

export function parsePricingCatalog(value: unknown): PricingCatalogTable[] {
  return unique(list(object(value).tables, (value) => {
    const raw = object(value);
    return { ...table(raw), global: bool(raw.global), columns: unique(list(raw.columns, (value) => {
      const column = object(value);
      return { id: id(column.id), name: text(column.name), logical_type: text(column.logical_type), currency: text(column.currency) };
    })) };
  }));
}

export function pricingSourceCarry(values: Record<string, string>): { mappings: CarryFields; sources: Record<string, string>; filter: null } {
  return { mappings: Object.fromEntries(Object.keys(values).map((key) => [key, { rule: "copy" as const, source: key }])), sources: values, filter: null };
}
