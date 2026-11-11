import type { SourcedValueDefinition } from "@/api/tauri";
import type { ProjectionSourceTable } from "./linkProjections";

export function matchingSourceColumns(table: ProjectionSourceTable, fieldType: string, currency: string) {
  return table.columns.filter((column) => column.fieldType.toLowerCase() === fieldType.toLowerCase()
    && (fieldType.toLowerCase() !== "money" || !currency || column.currency === currency));
}

export function sourcedGeneratedColumns(name: string, definition?: SourcedValueDefinition | null) {
  if (!definition) return [];
  return [{ name: `${name} source`, field_type: "value_source" }, ...definition.sources.flatMap(({ source }) =>
    "Table" in source ? [{ name: `${name} from ${source.Table.table}`, field_type: `link(${source.Table.table})` }] : [])];
}

export function canSourceColumn(column: { field_type: string; linked_value?: unknown; quantity_ledger?: boolean; boolean_ledger?: number; row_currency?: unknown; conversion?: unknown }): boolean {
  const type = column.field_type.toLowerCase();
  return !column.linked_value && !column.quantity_ledger && !column.boolean_ledger && !column.row_currency && !column.conversion
    && (type.startsWith("link(") ? type !== "link(company_directory)"
      : ["text", "boolean", "credit_card", "email_address", "duration", "period", "numeric", "int", "bigint", "money", "date", "time", "instant", "raw_datetime", "gtin_8", "gtin_12", "gtin_13", "gtin_14", "account_group", "account_balance_side", "account_statement_class"].includes(type)
        || /^(?:duration|time|instant|raw_datetime)\([0-9]+\)$/.test(type));
}


export function sourcedSourceTablesFromDetails(details: any, targets: string[]): ProjectionSourceTable[] {
  return (details?.tables ?? []).filter((table: any) => targets.includes(table.name)).map((table: any) => ({
    name: table.name,
    columns: (table.columns ?? []).filter((column: any) => !column.row_currency
      && canSourceColumn({ field_type: column.field_type })).map((column: any) => ({
      name: column.name, fieldType: column.field_type, currency: column.currency ?? "",
    })),
  }));
}
