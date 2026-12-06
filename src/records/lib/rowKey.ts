import { normalizeRecordId, type RecordId } from "./openExactRecord.ts";

/** A row of a table: a saved record, or the table's new entry. */
export type RowKey = { kind: "record"; id: RecordId } | { kind: "new" };

export function sameRow(a: RowKey, b: RowKey): boolean {
  return a.kind === "new" ? b.kind === "new" : b.kind === "record" && a.id === b.id;
}

export function isRowKey(value: unknown): value is RowKey {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<{ kind: unknown; id: unknown }>;
  return row.kind === "new" || (row.kind === "record" && typeof row.id === "string" && normalizeRecordId(row.id) === row.id);
}
