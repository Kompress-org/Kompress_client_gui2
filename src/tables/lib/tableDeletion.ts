import { normalizeRecordId } from "../../records/lib/openExactRecord.ts";

export type TableDeletionNavigation = {
  table_definition_id: string;
  profile_name: string;
  table_name: string;
  table_revision: string;
  column_id: string;
  column_name: string;
  link_table_definition_id: string;
  link_column_id: string;
  link_column_name: string;
};

// Each generated back-link belongs to one surviving host and one outgoing link.
export function readRemovedNavigations(value: unknown, sourceTableId?: string): TableDeletionNavigation[] | undefined {
  if (!Array.isArray(value)) return;
  const seen = new Set<string>();
  const result: TableDeletionNavigation[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") return;
    const { table_definition_id, profile_name, table_name, table_revision, column_id, column_name,
      link_table_definition_id, link_column_id, link_column_name } = row;
    if ([table_definition_id, table_revision, column_id, link_table_definition_id, link_column_id].some(id =>
      typeof id !== "string" || normalizeRecordId(id) !== id)) return;
    if ([profile_name, table_name, column_name, link_column_name].some(name => typeof name !== "string" || !name.trim())) return;
    sourceTableId ??= link_table_definition_id;
    const key = table_definition_id + "/" + column_id;
    if (sourceTableId !== link_table_definition_id || sourceTableId === table_definition_id || seen.has(key)) return;
    seen.add(key);
    result.push({ table_definition_id, profile_name, table_name, table_revision, column_id, column_name,
      link_table_definition_id, link_column_id, link_column_name });
  }
  return result;
}
