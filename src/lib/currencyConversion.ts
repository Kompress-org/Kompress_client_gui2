import type { Money } from "./money";
import { isCanonicalDate } from "./temporalCalendar.ts";

export const RateDateRule = { PreviousPublication: 1, OnOrBefore: 2, SpecificDate: 3 } as const;
export type RateDateRule = typeof RateDateRule[keyof typeof RateDateRule];
export const RateSource = { Official: 1, SavedCustom: 2, Manual: 3 } as const;
export type RateSource = typeof RateSource[keyof typeof RateSource];

export type RateSelectionDraft = {
  mode: "automatic" | "explicit";
  dateRule: RateDateRule;
  source: RateSource;
  specificDate: string;
  manualRate: string;
  sourceId: string;
  reason: string;
};

export type ExchangeRateSelection = {
  date_rule: RateDateRule;
  source: RateSource;
  specific_rate_date: string | null;
  manual_foreign_units: string | null;
  rate_source_id: string | null;
  reason: string;
};

export type CurrencyConversionOptions = { module_id: "exchange_rates"; options_json: string };

export type ConversionPreviewRequest = {
  profile_name: string;
  original: Money;
  conversion_basis_date: string;
  exchange_rate_selection: ExchangeRateSelection | null;
};

export type ConversionPreviewResult = {
  original: Money;
  converted: Money;
  rate_date: string | null;
  source_id: string;
  accounting_units: string | null;
  foreign_units: string | null;
  foreign_currency: string | null;
  selection_reason: string;
  module_id: string;
  provider_evidence_json: string;
};

export function defaultRateSelection(): RateSelectionDraft {
  return { mode: "automatic", dateRule: RateDateRule.PreviousPublication, source: RateSource.Official, specificDate: "", manualRate: "", sourceId: "", reason: "" };
}

export function parseRateDateRule(value: unknown): RateDateRule {
  if (value === 1 || value === 2 || value === 3) return value;
  throw new Error("conversion-invalid-date-rule");
}

export function parseRateSource(value: unknown): RateSource {
  if (value === 1 || value === 2 || value === 3) return value;
  throw new Error("conversion-invalid-source");
}

export function exchangeRateSelection(draft: RateSelectionDraft): ExchangeRateSelection | null {
  if (draft.mode === "automatic") return null;
  if (draft.mode !== "explicit") throw new Error("conversion-invalid-mode");
  const date_rule = parseRateDateRule(draft.dateRule);
  const source = parseRateSource(draft.source);
  const reason = draft.reason.trim();
  if (Array.from(reason).length > 1000) throw new Error("conversion-reason-too-long");
  if (date_rule === RateDateRule.SpecificDate && !isCanonicalDate(draft.specificDate)) throw new Error("conversion-date-required");
  if ((date_rule === RateDateRule.SpecificDate || source === RateSource.Manual) && !reason) throw new Error("conversion-reason-required");
  if (source === RateSource.Manual && date_rule !== RateDateRule.SpecificDate) throw new Error("conversion-manual-date-required");
  const manualRate = draft.manualRate.trim();
  if (source === RateSource.Manual && (!/^\d+(?:\.\d+)?$/.test(manualRate) || !/[1-9]/.test(manualRate))) throw new Error("conversion-positive-rate-required");
  return {
    date_rule, source, reason,
    specific_rate_date: date_rule === RateDateRule.SpecificDate ? draft.specificDate : null,
    manual_foreign_units: source === RateSource.Manual ? manualRate : null,
    rate_source_id: draft.sourceId.trim() || null,
  };
}

export function currencyConversionOptions(draft: RateSelectionDraft): CurrencyConversionOptions | null {
  const selection = exchangeRateSelection(draft);
  return selection ? { module_id: "exchange_rates", options_json: JSON.stringify(selection) } : null;
}

export function hasMoneyConversion(columns: readonly { name: string; field_type?: string; read_only?: boolean; generated?: boolean; generated_from?: string }[]): boolean {
  return columns.some((column) => column.generated && column.read_only && column.field_type === "money"
    && columns.some((source) => source.name === column.generated_from && source.field_type === "money"));
}
