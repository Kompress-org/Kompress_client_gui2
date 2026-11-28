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
