import type { RecordId } from "./openExactRecord.ts";
import { ConnectionErrorCode, grpcErrorCode } from "../../connection_management/recovery.ts";

/** A failed background read invalidates only the exact, still clean row that went missing. */
export function missingOnRefresh(error: unknown, requested: RecordId, current: RecordId | undefined, editing: boolean) {
  return !editing && current === requested && grpcErrorCode(error) === ConnectionErrorCode.NotFound;
}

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
  if (!state.shown) return "wait";
  if (state.unsaved || state.shownKeptRow || state.conflict) return "childCounts";
  if (state.editing || state.fieldEditing || state.busy || state.saving || state.filterEntry || state.linkPickerOpen || state.confirmOpen) return "wait";
  return "reload";
}

/** The grid reloads its rows only when none is edited, saving or loading. */
export function gridCanRefresh(state: { dirtyRows: number; editingCells: number; saving: boolean; loading: boolean; confirmOpen?: boolean }): boolean {
  return state.dirtyRows === 0 && state.editingCells === 0 && !state.saving && !state.loading && !state.confirmOpen;
}

export type FilterMatches = {
  /** The match at an offset and how many there are, or null past the last one. */
  at: (offset: number) => Promise<{ id: RecordId | null; total: number } | null>;
  /** The first matches, as many as one search returns. */
  first: () => Promise<(RecordId | null)[]>;
};

/**
 * Finds a row among the matches of a filter, 0 is outside them. Its old place and the
 * end, where a row often lands once it is indexed again, are tried before a longer search.
 */
export async function placeAmongMatches(id: RecordId, place: number, matches: FilterMatches): Promise<{ current: number; total: number }> {
  const first = await matches.at(0);
  if (!first) return { current: 0, total: 0 };
  const { total } = first;
  if (first.id === id) return { current: 1, total };
  for (const position of new Set([place, total])) {
    if (position > 1 && position <= total && (await matches.at(position - 1))?.id === id) return { current: position, total };
  }
  return { current: total > 1 ? (await matches.first()).indexOf(id) + 1 : 0, total };
}

// A metadata reload also loads the rows. Start only one request when both have changed.
export function pendingRecordRefresh(data: number, seenData: number, schema: number, seenSchema: number) {
  if (schema !== seenSchema) return "schema";
  return data !== seenData ? "rows" : null;
}

// A local write bumps the revision once. It cannot acknowledge earlier changes
// that arrived while reviewing the write or while a draft prevented reloading.
export function revisionAfterWrite(seen: number, revision: number) {
  return revision === seen + 1 ? revision : seen;
}
