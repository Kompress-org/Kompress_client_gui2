import type { PricingCatalogTable } from "../pricing.ts";

export type CatalogReferenceKind = "table" | "column";
export type CatalogChoice = { value: string; label: string };

export function catalogReferenceChoices(tables: readonly PricingCatalogTable[], kind: CatalogReferenceKind): CatalogChoice[] {
  return tables.flatMap((table) => kind === "table"
    ? [{ value: table.id, label: `${table.profile_name}.${table.table_name}` }]
    : table.columns.map((column) => ({ value: column.id, label: `${table.profile_name}.${table.table_name} → ${column.name}` })));
}
