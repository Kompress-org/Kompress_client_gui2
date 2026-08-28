import { translate as tr } from "@/i18n";
export type RecordArchivePolicyState = {
  viewingArchived: boolean;
  dirty: boolean;
};

export function recordMutationGuard(state: Pick<RecordArchivePolicyState, "viewingArchived">): string | null {
  return state.viewingArchived ? "Archived versions are read only." : null;
}

export function archiveGuard(state: RecordArchivePolicyState): string | null {
  if (state.viewingArchived) return tr("ui-this-version-is-already-archived-and-is-read-only");
  if (state.dirty) return tr("ui-save-or-discard-the-draft-before-archiving-this-record");
  return null;
}
