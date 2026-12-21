import type { ConversionDefinition, ExchangeRateDefinition, RowCurrencyDefinition } from "../api";
import { hasValidColumnDisplayNameBoundary } from "./columnDisplayNames.ts";

type Column = {
  name: string;
  field_type?: string;
  required?: boolean;
  currency?: string;
  row_currency?: RowCurrencyDefinition | null;
  conversion?: ConversionDefinition | null;
  exchange_rate?: ExchangeRateDefinition | null;
};
export type Rate = { name: string; definition: ExchangeRateDefinition };
export type RateDraft = {
  column: string;
  name: string;
  existing: string;
  definition: ExchangeRateDefinition;
};

export function rates(columns: readonly Column[]): Rate[] {
  return columns.flatMap(({ name, exchange_rate }) => exchange_rate ? [{ name, definition: exchange_rate }] : []);
}

export function ratesByOwner(details?: { tables?: { name: string; global?: boolean; columns?: Column[] }[] } | null) {
  const owners = new Map<string, Rate[]>();
  for (const table of details?.tables ?? []) {
    if (!table.global) owners.set(table.name, rates(table.columns ?? []));
  }
  return owners;
}

export function rateDraft(target: string, date = "", owner?: Rate): RateDraft {
  // The owner's currency column is scoped to its table. A line must choose its own source.
  if (!date && owner) return { name: "", column: "", existing: "",
    definition: { ...owner.definition, source_currency_column: "", owner_rate_column: owner.name, date_column: "" } };
  return { name: "", column: "", existing: "", definition: {
    source_currency: "", source_currency_column: "", target_currency: target, date_column: date, owner_rate_column: "",
  } };
}

export function rateDeclaration(name: string, exchange_rate: ExchangeRateDefinition) {
  return {
    name, field_type: "exchange_rate", exchange_rate,
    linked_value: null, indexed: false, quantity_ledger: false, boolean_ledger: 0 as const, required: false,
    unique: false, rounded: false, currency: "", compound: false, ledger_postings: [], row_currency: null, conversion: null,
  };
}

export function currencyColumns(columns: readonly Column[]) {
  return [...new Set(columns.flatMap(c => c.field_type === "currency" ? [c.name] :
    c.row_currency ? [c.row_currency.column || "currency"] : []))];
}

function accepts(rate: ExchangeRateDefinition, source: string, field: string) {
  return field ? field === rate.source_currency_column : !!source && rate.source_currency === source;
}

export function rateIssue(rate: ExchangeRateDefinition, owners: Rate[], dates: string[]) {
  if (!/^[A-Z]{3}$/.test(rate.target_currency)
    || (!rate.source_currency_column && !/^[A-Z]{3}$/.test(rate.source_currency))) return "builder-rate-currency";
  if (rate.owner_rate_column) {
    const owner = owners.find(r => r.name === rate.owner_rate_column)?.definition;
    if (!owner) return "builder-rate-owner-missing";
    if (owner.target_currency !== rate.target_currency || rate.date_column ||
      (owner.source_currency && rate.source_currency && owner.source_currency !== rate.source_currency)) return "builder-rate-mismatch";
  } else if (!dates.includes(rate.date_column)) return "builder-conversion-no-dates";
}

export function stageRate(draft: RateDraft, standalone: boolean, amount: string, source: string, field: string,
  columns: readonly Column[], owners: Rate[], dates: string[]) {
  const ownerName = draft.definition.owner_rate_column;
  const autoName = ownerName && ownerName !== amount && !columns.some(c => c.name === ownerName) ? ownerName : `${amount} FX`;
  const name = standalone ? amount : draft.existing || draft.name.trim() || autoName;
  const existing = rates(columns).find(rate => rate.name === draft.existing);
  const definition = existing?.definition ?? (standalone ? draft.definition : {
    ...draft.definition, source_currency: field ? "" : source, source_currency_column: field,
  });
  const result = {
    rate: existing ? null : rateDeclaration(name, definition),
    conversion: standalone ? null : { column: draft.column.trim(), rate_column: name, ledger_postings: [] },
  };
  if (!hasValidColumnDisplayNameBoundary(name)) return { ...result, issue: "msg-the-alias-is-empty-too-long-or-contains-unsupported-cha" as const };
  if (draft.existing && !existing) return { ...result, issue: "builder-rate-missing" as const };
  if (!existing && ((!standalone && name === amount) || columns.some(c => c.name === name))) {
    return { ...result, issue: "builder-rate-duplicate" as const };
  }
  if (!standalone && !accepts(definition, source, field)) return { ...result, issue: "builder-rate-currency" as const };
  return { ...result, issue: rateIssue(definition, owners, dates) };
}

export function generatedRateFields(column: Column, choices: Rate[]) {
  if (column.exchange_rate?.owner_rate_column) return [];
  if (column.exchange_rate) return [
    { source: `${column.name} rate mode`, fieldType: "exchange_rate_mode" },
    { source: `${column.name} rate date`, fieldType: "date" },
    { source: `${column.name} rate`, fieldType: "link(custom_rates)" },
  ];
  if (!column.conversion) return [];
  const rate = choices.find(rate => rate.name === column.conversion?.rate_column);
  if (!rate) return [];
  const converted = column.conversion.column || `${column.name} in ${rate.definition.target_currency}`;
  return [
    { source: converted, fieldType: "money" },
    { source: `${converted} conversion`, fieldType: "link(conversions)" },
  ];
}

export function invalidRateReference(columns: readonly Column[], owners: Rate[]) {
  const choices = rates(columns);
  const dates = columns.filter(c => c.field_type === "date" && c.required).map(c => c.name);
  const sources = currencyColumns(columns);
  for (const { definition } of choices) {
    if (definition.source_currency_column && !sources.includes(definition.source_currency_column)) return "builder-rate-currency";
    const issue = rateIssue(definition, owners, dates);
    if (issue) return issue;
  }
  if (columns.some(c => c.conversion && !choices.some(rate => rate.name === c.conversion?.rate_column))) return "builder-rate-missing";
}
