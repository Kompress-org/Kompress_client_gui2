import { recordTabCanClose } from "@/records/lib/recordTabStatus";
import { confirmUnsavedChanges, discardRecordBuffer } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { tabEditors } from "./recordTabs";

/** Snapshot membership before discarding. Clearing a draft can immediately
 * make it share a tab with the other pane's saved record. */
export async function requestCloseRecordTab(key: string) {
  const editors = tabEditors(useWorkspace.getState(), key);
  if (!editors.length || !editors.every(recordTabCanClose)) return;
  const hasChanges = editors.some((editor) => editor.dirty || editor.kept.length > 0);
  if (hasChanges && !await confirmUnsavedChanges(true)) return;
  const state = useWorkspace.getState();
  const current = tabEditors(state, key);
  if (current.length !== editors.length || current.some((editor, index) =>
    editor.key !== editors[index].key || !recordTabCanClose(editor))) return;
  for (const editor of editors) discardRecordBuffer(editor.key);
  state.closeRecordTab(editors.map((editor) => editor.key));
}
