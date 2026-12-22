import { isCanonicalDate } from "../../shared/temporal/temporalCalendar.ts";
import type { ColumnInfo, ConversionDefinition, ExchangeRateDefinition } from "../../tables/api";
import type { MoneyCurrency } from "../../records/lib/interactionColumns";

export const CompanionRole = { Unspecified: 0, Source: 1, Extension: 2, Type: 3, Country: 4, CallingCode: 5,
  Bban: 6, BankIdentifier: 7, BranchIdentifier: 8, Converted: 9, Conversion: 10, RateMode: 11, RateDate: 12, Rate: 13 } as const;
export type CompanionRole = typeof CompanionRole[keyof typeof CompanionRole];

export function parseCompanionRole(value: unknown): CompanionRole {
  if (typeof value === "number" && Object.values(CompanionRole).includes(value as CompanionRole)) return value as CompanionRole;
  throw new Error("Invalid companion role");
}

export const rateModeValues = ["automatic", "ecb_for_date", "manual"] as const;
export type RateMode = typeof rateModeValues[number];

export function parseRateMode(value: unknown): RateMode {
  if (rateModeValues.includes(value as RateMode)) return value as RateMode;
  throw new Error("conversion-invalid-mode");
}

type ConversionField = {
  dataKey: string;
  generatedFrom?: string;
  generatedRole?: CompanionRole;
  conversion?: ConversionDefinition;
  exchangeRate?: ExchangeRateDefinition;
  conversionCurrency?: MoneyCurrency;
  conversionInputs?: string[];
  isComputed?: boolean;
  overridableScript?: boolean;
  columnInfo?: ColumnInfo;
  sourceCurrency?: boolean;
};

export function isRateSelector(field: ConversionField) {
  return field.generatedRole === CompanionRole.RateMode || field.generatedRole === CompanionRole.RateDate;
}

/** Rates are independent of their amounts and may have no local consumers. */
export function recordRates<T extends ConversionField>(fields: readonly T[]) {
  return fields.flatMap((selection) => {
    const rate = selection.exchangeRate;
    if (!rate) return [];
    const members = fields.filter(field => field.conversion?.rate_column === selection.dataKey);
    const controls = fields.filter(field => field.generatedFrom === selection.dataKey && isRateSelector(field));
    const mode = controls.find(field => field.generatedRole === CompanionRole.RateMode);
    const proofs = fields.filter(field => field.generatedRole === CompanionRole.Conversion
      && members.some(member => member.dataKey === field.generatedFrom));
    return [{ selection, members, controls, proofs, mode, rate }];
  });
}

export function waitingForRate(fields: readonly ConversionField[], field: ConversionField, saved: (key: string) => string) {
  const rate = field.exchangeRate ?? fields.find(f => f.dataKey === field.conversion?.rate_column)?.exchangeRate;
  if (!rate || (!field.exchangeRate && !saved(field.dataKey))) return false;
  const currency = rate.source_currency || saved(rate.source_currency_column);
  if (!currency || currency === rate.target_currency) return false;
  if (field.exchangeRate) return !saved(field.dataKey);
  const proof = fields.find(f => f.generatedFrom === field.dataKey && f.generatedRole === CompanionRole.Conversion);
  return !!proof && !saved(proof.dataKey);
}

/** An edited conversion is only authoritative after server review. Keep its saved proof intact. */
export function conversionDependents(fields: readonly ConversionField[], changed: string) {
  return fields.flatMap((result, index) => {
    if (result.generatedRole !== CompanionRole.Converted) return [];
    const amount = fields.find(field => field.dataKey === result.generatedFrom);
    if (!amount?.conversion) return [];
    const rate = amount.conversion.rate_column;
    const inputs = [
      amount.dataKey, ...(amount.conversionInputs ?? []),
      ...fields.filter(field => field.generatedFrom === rate && isRateSelector(field)).map(field => field.dataKey),
    ];
    return inputs.includes(changed) ? [{ index, inputs }] : [];
  });
}

export function needsRateReview(fields: readonly ConversionField[], baseline: Record<string, string>, data: Record<string, unknown>) {
  const changed = (key: string) => Object.hasOwn(data, key) && data[key] !== (baseline[key] ?? "");
  const scripted = (field: ConversionField) => !!field.overridableScript || !!field.columnInfo?.script;
  return fields.some((field) => {
    if (isRateSelector(field)) {
      // Posting selectors belong to accounting and have no draft conversion to review.
      const source = fields.find((amount) => amount.dataKey === field.generatedFrom);
      return source?.generatedFrom !== "accounting" && (changed(field.dataKey) || scripted(field));
    }
    return !!(field.conversion || field.exchangeRate) && ((!!field.conversion && (changed(field.dataKey) || field.isComputed || scripted(field)))
      || field.conversionInputs?.some((key) => changed(key)
        || fields.some((input) => input.dataKey === key && (scripted(input) || (input.isComputed && !input.sourceCurrency))))
      || waitingForRate(fields, field, (key) => baseline[key]));
  });
}

/** Only explicitly selected dates are editable inputs. */
export function derivedRateValue(fields: readonly ConversionField[], field: ConversionField, value: (key: string) => string): boolean {
  if (field.exchangeRate || field.generatedRole === CompanionRole.Converted || field.generatedRole === CompanionRole.Conversion) return true;
  if (field.generatedRole === CompanionRole.Rate) return true;
  if (!isRateSelector(field)) return false;
  const owner = fields.find(candidate => candidate.dataKey === field.generatedFrom);
  if (owner?.exchangeRate?.owner_rate_column) return true;
  if (field.generatedRole === CompanionRole.RateMode) return false;
  const mode = fields.find((candidate) => candidate.generatedRole === CompanionRole.RateMode && candidate.generatedFrom === field.generatedFrom);
  return !mode || value(mode.dataKey) === "automatic";
}

export function conversionInputLocked(fields: readonly ConversionField[], field: ConversionField, value: (key: string) => string): boolean {
  if (derivedRateValue(fields, field, value)) return true;
  for (const proof of fields.filter((candidate) => candidate.generatedRole === CompanionRole.Conversion && value(candidate.dataKey))) {
    const source = fields.find((candidate) => candidate.dataKey === proof.generatedFrom);
    // Only declared money conversions participate in reviewed edits. Keep posting inputs protected.
    if (source?.conversion && source.generatedFrom !== "accounting") continue;
    if (field.dataKey === proof.generatedFrom || field.generatedFrom === proof.generatedFrom
      || source?.conversionInputs?.includes(field.dataKey)) return true;
  }
  return false;
}

export function clearRateModeInputs(fields: readonly ConversionField[], mode: ConversionField, value: string, clear: (key: string) => void): void {
  const selected = parseRateMode(value);
  for (const field of fields.filter((candidate) => candidate.generatedFrom === mode.generatedFrom)) {
    if (field.generatedRole === CompanionRole.RateDate && selected !== "ecb_for_date") clear(field.dataKey);
  }
}

export function rateDates(fields: readonly ConversionField[], field: ConversionField, accountingDate?: string) {
  const parent = fields.find(candidate => candidate.dataKey === field.generatedFrom);
  const basis = parent?.exchangeRate?.date_column || accountingDate;
  const date = fields.find(candidate => candidate.generatedFrom === field.generatedFrom && candidate.generatedRole === CompanionRole.RateDate);
  return basis && date ? { basis, date: date.dataKey } : undefined;
}

export function manualDateBasis(value: string) {
  return isCanonicalDate(value) ? value : undefined;
}

export function laterRateDate(fields: readonly ConversionField[], field: ConversionField, value: (key: string) => string, accountingDate?: string) {
  if (field.generatedRole !== CompanionRole.RateDate) return false;
  const dates = rateDates(fields, field, accountingDate);
  const mode = fields.find(candidate => candidate.generatedFrom === field.generatedFrom && candidate.generatedRole === CompanionRole.RateMode);
  const choice = mode && value(mode.dataKey);
  if (!dates || (choice !== "manual" && choice !== "ecb_for_date")) return false;
  const entered = value(dates.date);
  const basis = value(dates.basis);
  return isCanonicalDate(entered) && isCanonicalDate(basis) && entered > basis;
}
