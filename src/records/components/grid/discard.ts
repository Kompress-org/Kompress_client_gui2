import { translate as tr } from "@/i18n";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";

export async function requestGridDiscard(
  profile: string, table: string, count: number, isCurrent: () => boolean, discard: () => void,
) {
  if (!count || !isCurrent()) return;
  const description = tr("record-grid-discard-description", { profile, table, count });
  if (await confirmUnsavedChanges(true, description) && isCurrent()) discard();
}
