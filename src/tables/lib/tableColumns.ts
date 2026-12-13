import { moneyCurrenciesOf } from "../../records/lib/interactionColumns.ts";

export const SYSTEM_COLUMNS = new Set(["id", "deleted", "created_at", "row_revision"]);

export type EditableTableColumn = {
  name: string;
  fieldType?: string;
  storageType?: string;
  currency?: string | null;
};

/** Splits a `profile.table` selection string into its profile and table parts. */
export function tableParts(value: string): { profile: string; table: string } | null {
  const dot = value.indexOf(".");
  if (dot <= 0 || dot === value.length - 1) return null;
  return { profile: value.slice(0, dot), table: value.slice(dot + 1) };
}

/** Finds a table's metadata entry inside a profile details response. */
export function tableDefinition(details: any, table: string): any {
  return (details?.tables ?? details?.profile?.tables ?? []).find(
    (candidate: any) => (candidate?.name ?? candidate?.table_name ?? candidate?.tableName) === table,
  );
}

/**
 * Merges physical table structure and profile metadata into the table's editable
 * columns (excluding system columns, internal `__` fields, and child references).
 */
export function editableTableColumns(structure: any, details: any, table: string): EditableTableColumn[] {
  const detail = tableDefinition(details, table);
  const moneyCurrencies = moneyCurrenciesOf(structure);
  const sources: any[][] = [
    structure?.columns,
    structure?.table_structure?.columns,
    structure?.tableStructure?.columns,
    detail?.columns,
  ].filter(Array.isArray);
  const columns = new Map<string, EditableTableColumn>();
  for (const source of sources) {
    for (const raw of source) {
      const name = String(raw?.name ?? raw?.column_name ?? raw?.columnName ?? "").trim();
      if (!name || name.startsWith("__") || SYSTEM_COLUMNS.has(name)) continue;
      if (raw?.child_reference ?? raw?.childReference) continue;
      if (raw?.system === true || raw?.is_system === true || raw?.isSystem === true) continue;
      const fieldType = raw?.field_type ?? raw?.fieldType ?? raw?.logical_type ?? raw?.logicalType;
      const storageType = raw?.data_type ?? raw?.dataType;
      const money = moneyCurrencies[name];
      const currency = money?.kind === "fixed" ? money.code : (raw?.currency ?? null);
      const existing = columns.get(name);
      columns.set(name, {
        name,
        fieldType: fieldType ? String(fieldType) : existing?.fieldType,
        storageType: storageType ? String(storageType) : existing?.storageType,
        currency: currency ?? existing?.currency ?? null,
      });
    }
  }
  return Array.from(columns.values());
}
