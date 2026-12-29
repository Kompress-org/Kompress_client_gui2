import { normalizeRecordId, type RecordId } from "./openExactRecord.ts";
import { recordEditOwner } from "../panes/editing.ts";
import type { RecordBuffer } from "@/workspace/store";

/** A row of a table: a saved record, or the table's new entry. */
export type RowKey = { kind: "record"; id: RecordId } | { kind: "new" };

/** Find the editor that owns the unfinished new entry, including a parked draft. */
export function unfinishedEntry(buffers: readonly RecordBuffer[], profile: string, table: string) {
  return buffers.find(buffer => buffer.profile === profile && buffer.table === table
    && (buffer.newRecord && buffer.dirty || buffer.kept.some(({ row }) => row.kind === "new")));
}

export function hasRecordDraft(buffers: readonly RecordBuffer[], profile: string, table: string, id: RecordId): boolean {
  return !!recordEditOwner(buffers, profile, table, id);
}

export function sameRow(a: RowKey, b: RowKey): boolean {
  return a.kind === "new" ? b.kind === "new" : b.kind === "record" && a.id === b.id;
}

export function isRowKey(value: unknown): value is RowKey {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Partial<{ kind: unknown; id: unknown }>;
  return row.kind === "new" || (row.kind === "record" && typeof row.id === "string" && normalizeRecordId(row.id) === row.id);
}
