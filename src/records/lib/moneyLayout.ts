import { translate as tr } from "@/i18n";
import type { FieldDefinition } from "./state";

type CurrencyField = { kind: "fixed"; code: string } | { kind: "column"; name: string; editable: boolean } | { kind: "source"; name: string };
type MoneyGroup = { currency: CurrencyField; amounts: string[]; source_link: string | null; fill: "Unspecified" | "Manual" | "DefaultFromSource" | "LockedToSource" };
type LaidOutField = { kind: "column"; value: string } | { kind: "fixed_currency"; value: string } | { kind: "source_currency"; value: string };

/** A currency field that follows the source a link field points at. */
export type CurrencySource = { currency: string; link: string; amounts: string[]; fill: MoneyGroup["fill"] };

function moneyGroups(structure: any): MoneyGroup[] {
  return structure?.money_groups ?? [];
}

/** The fields in the order the server's layout puts them: one currency above its amounts. */
export function layOutMoneyFields(defs: FieldDefinition[], structure: any): FieldDefinition[] {
  const layout: LaidOutField[] = structure?.field_layout ?? [];
  const groups = moneyGroups(structure);
  const byKey = new Map(defs.map((def) => [def.dataKey, def]));
  const editable = new Set(groups.flatMap((group) => group.currency.kind === "column" && group.currency.editable ? [group.currency.name] : []));
  const sourced = new Set(groups.flatMap((group) => group.currency.kind === "column" && group.source_link ? [group.currency.name] : []));
  const placed = new Set<string>();
  const fields = layout.flatMap((entry): FieldDefinition[] => {
    if (entry.kind === "source_currency") {
      const group = groups.find(({ currency }) => currency.kind === "source" && currency.name === entry.value);
      if (!group?.amounts.some((amount) => byKey.has(amount))) return [];
      return [{ originalDisplayName: entry.value, displayName: entry.value, dataKey: entry.value, dataType: "text", isLink: false, isComputed: true, sourceCurrency: true }];
    }
    if (entry.kind === "fixed_currency") {
      const group = groups.find(({ currency }) => currency.kind === "fixed" && currency.code === entry.value);
      if (!group?.amounts.some((amount) => byKey.has(amount))) return [];
      const label = tr("td-currency");
      return [{ originalDisplayName: label, displayName: label, dataKey: `__fixed_currency_${entry.value}`, dataType: "text", isLink: false, isComputed: true, fixedCurrency: entry.value }];
    }
    const def = byKey.get(entry.value);
    if (!def) return [];
    placed.add(def.dataKey);
    return [{ ...def, ...(editable.has(def.dataKey) ? { currencyChoice: true } : {}), ...(sourced.has(def.dataKey) ? { sourcedCurrency: true } : {}) }];
  });
  return [...fields, ...defs.filter((def) => !placed.has(def.dataKey))];
}

export function currencySourcesOf(structure: any): CurrencySource[] {
  return moneyGroups(structure).flatMap((group) => (group.currency.kind === "column" || group.currency.kind === "source") && group.source_link
    ? [{ currency: group.currency.name, link: group.source_link, amounts: group.amounts, fill: group.fill }]
    : []);
}
