import type { AffectedRecord } from "./calculationStates.ts";
import type { RecordId } from "./openExactRecord.ts";

export type RecordInvalidation = { kind: "row"; table: string; id: RecordId } | { kind: "table"; table: string };
export type PendingRows = Map<string, Set<RecordId> | "all">;
/** A reconnect invalidates the entire profile. A table event supersedes any individual rows. */
export type RowChanges = ReadonlyMap<string, ReadonlySet<RecordId> | "all"> | null;

export function addRecordChange(rows: PendingRows, event: RecordInvalidation) {
  if (event.kind === "table") {
    rows.set(event.table, "all");
    return;
  }
  const ids = rows.get(event.table);
  if (!ids) rows.set(event.table, new Set([event.id]));
  else if (ids !== "all") ids.add(event.id);
}

// A live total can change without advancing its row revision. Always invalidate
// the returned identities, including same-revision rows, after a successful write.
type Listener = (profile: string, changes: readonly RecordInvalidation[]) => void;
const localWrites = new Set<Listener>();

export function onCommittedRecords(listener: Listener) {
  localWrites.add(listener);
  return () => { localWrites.delete(listener); };
}

export function committedRecords<T extends { success: boolean; affected_records: AffectedRecord[] }>(profile: string, response: T): T {
  if (response.success && response.affected_records.length) {
    const rows = response.affected_records.map(({ table_name, id }) => ({ kind: "row" as const, table: table_name, id }));
    for (const listener of localWrites) listener(profile, rows);
  }
  return response;
}

export function committedTables(profile: string, tables: string[]) {
  const events = tables.map(table => ({ kind: "table" as const, table }));
  for (const listener of localWrites) listener(profile, events);
}

export function affectsRecord(rows: RowChanges, table: string, id: RecordId): boolean {
  if (!rows) return true;
  const ids = rows.get(table);
  return ids === "all" || !!ids?.has(id);
}

/** What the form is doing when saved rows change in another buffer. */
export type RecordRefreshState = {
  /** The form is shown (not the grid) in the active buffer. */
  shown: boolean;
  editing: boolean;
  fieldEditing: boolean;
  busy: boolean;
  saving: boolean;
  conflict: boolean;
  viewingSavedVersion: boolean;
  filterEntry: boolean;
  linkPickerOpen: boolean;
  confirmOpen: boolean;
  /** A kept draft is on screen. */
  shownKeptRow: boolean;
  /** The row, its prices or its picked links have edits. */
  unsaved: boolean;
};

/**
 * `reload`: the shown row can be replaced by the saved one.
 * `childCounts`: the row has edits, so only its read-only counts refresh.
 * `wait`: try again once the form is idle.
 */
export type RecordRefreshDecision = "reload" | "childCounts" | "wait";

export function recordRefreshDecision(state: RecordRefreshState): RecordRefreshDecision {
  if (!state.shown || state.viewingSavedVersion) return "wait";
  if (state.unsaved || state.shownKeptRow || state.conflict) return "childCounts";
  if (state.editing || state.fieldEditing || state.busy || state.saving || state.filterEntry || state.linkPickerOpen || state.confirmOpen) return "wait";
  return "reload";
}

/** The grid reloads its rows only when none is edited, saving or loading. */
export function gridCanRefresh(state: { dirtyRows: number; editingCells: number; saving: boolean; loading: boolean }): boolean {
  return state.dirtyRows === 0 && state.editingCells === 0 && !state.saving && !state.loading;
}
