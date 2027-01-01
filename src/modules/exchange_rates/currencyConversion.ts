import type { Money } from "@/shared/utils/money";
import { isCanonicalDate } from "../../shared/temporal/temporalCalendar.ts";

export const RateDateRule = { PreviousPublication: 1, OnOrBefore: 2, SpecificDate: 3 } as const;
export type RateDateRule = typeof RateDateRule[keyof typeof RateDateRule];
export const RateSource = { Official: 1, SavedCustom: 2 } as const;
export type RateSource = typeof RateSource[keyof typeof RateSource];

export type RateSelectionDraft = {
  mode: "automatic" | "explicit";
  dateRule: RateDateRule;
  source: RateSource;
  specificDate: string;
  sourceId: string;
  reason: string;
};

export type ExchangeRateSelection = {
  date_rule: RateDateRule;
  source: RateSource;
  specific_rate_date: string | null;
  custom_rate_record_id: string | null;
  custom_rate_row_revision: string | null;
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
  return { mode: "automatic", dateRule: RateDateRule.PreviousPublication, source: RateSource.Official, specificDate: "", sourceId: "", reason: "" };
}

export function parseRateDateRule(value: unknown): RateDateRule {
  if (value === 1 || value === 2 || value === 3) return value;
  throw new Error("conversion-invalid-date-rule");
}

export function parseRateSource(value: unknown): RateSource {
  if (value === 1 || value === 2) return value;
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
  if (date_rule === RateDateRule.SpecificDate && !reason) throw new Error("conversion-reason-required");
  return {
    date_rule, source, reason,
    specific_rate_date: date_rule === RateDateRule.SpecificDate ? draft.specificDate : null,
    custom_rate_record_id: null,
    custom_rate_row_revision: null,
    rate_source_id: draft.sourceId.trim() || null,
  };
}

export const CompanionRole = { Unspecified: 0, Source: 1, Extension: 2, Type: 3, Country: 4, CallingCode: 5,
  Bban: 6, BankIdentifier: 7, BranchIdentifier: 8, ExchangeRateDate: 14, ExchangeRate: 15 } as const;
export type CompanionRole = typeof CompanionRole[keyof typeof CompanionRole];

export function parseCompanionRole(value: unknown): CompanionRole {
  if (typeof value === "number" && Object.values(CompanionRole).includes(value as CompanionRole)) return value as CompanionRole;
  throw new Error("Invalid companion role");
}
