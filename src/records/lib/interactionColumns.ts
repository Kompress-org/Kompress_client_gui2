import type { InteractionColumn } from "../../interactions/types.ts";
import type { FieldDefinition } from "./state.ts";

/** Where a money column's currency comes from: one code for every row, or a column of the row. */
export type MoneyCurrency = { kind: "fixed"; code: string } | { kind: "column"; name: string };

/** The currency of each money column, by amount column, from the table structure's money groups. */
export function moneyCurrenciesOf(structure: any): Record<string, MoneyCurrency> {
  const currencies: Record<string, MoneyCurrency> = {};
  for (const group of structure?.money_groups ?? []) {
    const currency = group?.currency;
    const source: MoneyCurrency | null = currency?.kind === "fixed" && currency.code ? { kind: "fixed", code: currency.code }
      : (currency?.kind === "column" || currency?.kind === "source") && currency.name ? { kind: "column", name: currency.name }
      : null;
    if (!source) continue;
    for (const amount of group.amounts ?? []) currencies[amount] = source;
  }
  return currencies;
}

/** Whether a form field is a column of the table that rules can read: not a child count, a projection or a shown currency. */
export function isInteractionField(field: FieldDefinition): boolean {
  return !field.childReference && !field.dataKey.startsWith("__") && !field.fixedCurrency && !field.sourceCurrency;
}

function currencyCode(text: string | undefined): string | null {
  const code = (text ?? "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/**
 * The columns rules read, by the names rules use. A money column carries
 * its currency: the fixed one, or the one the row holds now.
 */
export function interactionColumnsFor(
  fields: readonly FieldDefinition[],
  moneyCurrencies: Record<string, MoneyCurrency>,
  valueOf: (dataKey: string) => string,
): InteractionColumn[] {
  return fields.filter(isInteractionField).map((field) => {
    const source = moneyCurrencies[field.dataKey];
    const currency = source?.kind === "fixed" ? currencyCode(source.code)
      : source?.kind === "column" ? currencyCode(valueOf(source.name))
      : currencyCode(field.columnInfo?.fixed_currency ?? undefined);
    return {
      name: field.dataKey,
      field_type: field.fieldType || field.columnInfo?.declared_type || field.dataType,
      ...(currency ? { currency } : {}),
    };
  });
}

/** The values rules read, by column name. */
export function interactionValuesFor(fields: readonly FieldDefinition[], valueOf: (dataKey: string) => string): Record<string, string> {
  return Object.fromEntries(fields.filter(isInteractionField).map((field) => [field.dataKey, valueOf(field.dataKey)]));
}
