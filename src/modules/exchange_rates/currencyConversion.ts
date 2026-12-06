import { translate as tr } from "../../i18n";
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
  custom_rate_version: string | null;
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
    custom_rate_version: null,
    rate_source_id: draft.sourceId.trim() || null,
  };
}

export function currencyConversionOptions(draft: RateSelectionDraft): CurrencyConversionOptions | null {
  const selection = exchangeRateSelection(draft);
  return selection ? { module_id: "exchange_rates", options_json: JSON.stringify(selection) } : null;
}

export function hasMoneyConversion(columns: readonly { name: string; field_type?: string; read_only?: boolean; generated?: boolean; generated_from?: string; generated_role?: number }[]): boolean {
  return columns.some((column) => column.generated_role === CompanionRole.Converted && column.read_only && column.field_type === "money"
    && columns.some((source) => source.name === column.generated_from && source.field_type === "money"));
}

export const CompanionRole = { Unspecified: 0, Source: 1, Extension: 2, Type: 3, Country: 4, CallingCode: 5,
  Bban: 6, BankIdentifier: 7, BranchIdentifier: 8, Converted: 9, Conversion: 10, RateMode: 11, RateDate: 12, Rate: 13 } as const;
export type CompanionRole = typeof CompanionRole[keyof typeof CompanionRole];

export function parseCompanionRole(value: unknown): CompanionRole {
  if (typeof value === "number" && Object.values(CompanionRole).includes(value as CompanionRole)) return value as CompanionRole;
  throw new Error("Invalid companion role");
}

export const rateModeValues = ["none", "date", "rate", "date_and_rate"] as const;
export type RateMode = typeof rateModeValues[number];

export function parseRateMode(value: unknown): RateMode {
  if (rateModeValues.includes(value as RateMode)) return value as RateMode;
  throw new Error("conversion-invalid-mode");
}

export function rateModeLabel(value: string): string {
  return tr(`conversion-row-mode-${parseRateMode(value)}`);
}

type ConversionField = { dataKey: string; generatedFrom?: string; generatedRole?: CompanionRole; conversionInputs?: string[] };

export function conversionInputLocked(fields: readonly ConversionField[], field: ConversionField, value: (key: string) => string): boolean {
  for (const proof of fields.filter((candidate) => candidate.generatedRole === CompanionRole.Conversion && value(candidate.dataKey))) {
    const source = fields.find((candidate) => candidate.dataKey === proof.generatedFrom);
    if (field.dataKey === proof.generatedFrom || field.generatedFrom === proof.generatedFrom
      || source?.conversionInputs?.includes(field.dataKey)) return true;
  }
  if (field.generatedRole !== CompanionRole.RateDate && field.generatedRole !== CompanionRole.Rate) return false;
  const mode = fields.find((candidate) => candidate.generatedRole === CompanionRole.RateMode && candidate.generatedFrom === field.generatedFrom);
  const selected = mode ? value(mode.dataKey) : "none";
  return field.generatedRole === CompanionRole.RateDate
    ? selected !== "date" && selected !== "date_and_rate"
    : selected !== "rate" && selected !== "date_and_rate";
}

export function clearRateModeInputs(fields: readonly ConversionField[], mode: ConversionField, value: string, clear: (key: string) => void): void {
  const selected = parseRateMode(value);
  for (const field of fields.filter((candidate) => candidate.generatedFrom === mode.generatedFrom)) {
    if (field.generatedRole === CompanionRole.RateDate && selected !== "date" && selected !== "date_and_rate"
      || field.generatedRole === CompanionRole.Rate && selected !== "rate" && selected !== "date_and_rate") clear(field.dataKey);
  }
}
