export type RecordArchivePolicyState = {
  viewingArchived: boolean;
  dirty: boolean;
};

export function recordMutationGuard(state: Pick<RecordArchivePolicyState, "viewingArchived">): string | null {
  return state.viewingArchived ? "Archived versions are read only." : null;
}

export function archiveGuard(state: RecordArchivePolicyState): string | null {
  if (state.viewingArchived) return "This version is already archived and is read only.";
  if (state.dirty) return "Save or discard the draft before archiving this record.";
  return null;
}
