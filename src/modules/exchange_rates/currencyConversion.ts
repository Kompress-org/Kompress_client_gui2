import type { Money } from "@/shared/utils/money";
import type { Int64 } from "@/shared/utils/int64";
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

/** The choice as the direct preview takes it. */
export type ExchangeRateSelection = {
  date_rule: RateDateRule;
  source: RateSource;
  specific_rate_date: string | null;
  custom_rate_record_id: Int64 | null;
  custom_rate_revision: Int64 | null;
  rate_source_id: string | null;
  reason: string;
};

/** `options_json` is saved as it arrives and counted into hashes. Only `savedRateSelection` writes it. */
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
    custom_rate_revision: null,
    rate_source_id: draft.sourceId.trim() || null,
  };
}

/**
 * The same choice as a saved conversion keeps it. These keys are storage, so the revision of
 * the rate stays `custom_rate_version` here whatever the contract calls it, and the server
 * refuses any other key. Its integers are written digit by digit, a JavaScript number would round them.
 */
export function savedRateSelection(selection: ExchangeRateSelection): CurrencyConversionOptions {
  const integer = (value: Int64 | null) => value === null ? "null" : BigInt(value).toString();
  const fields = {
    date_rule: String(selection.date_rule),
    source: String(selection.source),
    specific_rate_date: JSON.stringify(selection.specific_rate_date),
    reason: JSON.stringify(selection.reason),
    rate_source_id: JSON.stringify(selection.rate_source_id),
    custom_rate_record_id: integer(selection.custom_rate_record_id),
    custom_rate_version: integer(selection.custom_rate_revision),
  };
  const options_json = `{${Object.entries(fields).map(([key, json]) => `"${key}":${json}`).join(",")}}`;
  return { module_id: "exchange_rates", options_json };
}

export const CompanionRole = { Unspecified: 0, Source: 1, Extension: 2, Type: 3, Country: 4, CallingCode: 5,
  Bban: 6, BankIdentifier: 7, BranchIdentifier: 8, ExchangeRateDate: 14, ExchangeRate: 15 } as const;
export type CompanionRole = typeof CompanionRole[keyof typeof CompanionRole];

export function parseCompanionRole(value: unknown): CompanionRole {
  if (typeof value === "number" && Object.values(CompanionRole).includes(value as CompanionRole)) return value as CompanionRole;
  throw new Error("Invalid companion role");
}
