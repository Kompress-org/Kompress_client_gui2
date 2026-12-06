import { translate as tr } from "@/i18n";
export type RecordSaveVersionPolicyState = {
  viewingSavedVersion: boolean;
  dirty: boolean;
};

export function recordMutationGuard(state: Pick<RecordSaveVersionPolicyState, "viewingSavedVersion">): string | null {
  return state.viewingSavedVersion ? tr("record-saved-version-read-only") : null;
}

export function saveVersionGuard(state: RecordSaveVersionPolicyState): string | null {
  if (state.viewingSavedVersion) return tr("ui-saved-version-read-only");
  if (state.dirty) return tr("ui-save-or-discard-draft-before-saving-version");
  return null;
}
