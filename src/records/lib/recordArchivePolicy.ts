import { translate as tr } from "@/i18n";

export function recordMutationGuard(state: { viewingSavedVersion: boolean }): string | null {
  return state.viewingSavedVersion ? tr("record-saved-version-read-only") : null;
}
