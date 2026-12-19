import type { ConversionDefinition, RowCurrencyDefinition } from "../api";

type Amount = {
  currency?: string;
  row_currency?: RowCurrencyDefinition | null;
  conversion?: ConversionDefinition | null;
};

export type RateGroup = {
  conversion: ConversionDefinition;
  currency: string;
  currencyColumn: string;
};

export function rateGroups(columns: readonly Amount[]): RateGroup[] {
  const found = new Map<string, RateGroup>();
  for (const { currency, row_currency, conversion } of columns) {
    if (!conversion?.rate_group || found.has(conversion.rate_group)) continue;
    found.set(conversion.rate_group, {
      conversion,
      currency: row_currency ? "" : currency || "",
      currencyColumn: row_currency ? row_currency.column || "currency" : "",
    });
  }
  return [...found.values()];
}

export function ratesByOwner(details?: { tables?: { name: string; global?: boolean; columns?: Amount[] }[] } | null) {
  const owners = new Map<string, RateGroup[]>();
  for (const table of details?.tables ?? []) {
    if (!table.global) owners.set(table.name, rateGroups(table.columns ?? []));
  }
  return owners;
}

export function reuseRate(draft: ConversionDefinition, group: RateGroup, fromOwner: boolean): ConversionDefinition {
  return {
    ...group.conversion,
    column: draft.column,
    date_column: fromOwner ? draft.date_column : group.conversion.date_column,
    inherit_owner_rate: fromOwner || group.conversion.inherit_owner_rate,
  };
}

export function rateDefinition(draft: ConversionDefinition | null, defaultTarget: string) {
  return draft && { ...draft, target_currency: draft.target_currency.trim() || defaultTarget, rate_group: draft.rate_group.trim() };
}

export function generatedRateFields(amount: string, rate: ConversionDefinition) {
  const converted = rate.column || `${amount} in ${rate.target_currency}`;
  const selector = rate.rate_group || converted;
  return [
    { source: converted, fieldType: "money" },
    { source: `${converted} conversion`, fieldType: "link(conversions)" },
    { source: `${selector} rate mode`, fieldType: "exchange_rate_mode" },
    { source: `${selector} rate date`, fieldType: "date" },
    { source: `${selector} rate`, fieldType: "link(custom_rates)" },
  ];
}

export function rateGroupIssue(
  amount: Amount,
  groups: RateGroup[],
  ownerGroups: RateGroup[],
): "builder-rate-owner-missing" | "builder-rate-mismatch" | "builder-rate-currency" | undefined {
  const rate = amount.conversion;
  if (!rate) return;
  const local = groups.find((group) => group.conversion.rate_group === rate.rate_group);
  const owner = rate.inherit_owner_rate ? ownerGroups.find((group) => group.conversion.rate_group === rate.rate_group) : null;
  if (rate.inherit_owner_rate && !owner) return "builder-rate-owner-missing";
  if ((local && (local.conversion.date_column !== rate.date_column ||
      local.conversion.target_currency !== rate.target_currency ||
      local.conversion.inherit_owner_rate !== rate.inherit_owner_rate))
    || (owner && owner.conversion.target_currency !== rate.target_currency)) return "builder-rate-mismatch";
  const currencyColumn = amount.row_currency ? amount.row_currency.column || "currency" : "";
  if ((local && local.currencyColumn !== currencyColumn) ||
      (!currencyColumn && amount.currency && [local, owner].some((group) => group?.currency && group.currency !== amount.currency))) {
    return "builder-rate-currency";
  }
}
