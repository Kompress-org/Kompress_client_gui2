import type { RecordCloseReason } from "@/records/buffers";
import { recordTabCanClose } from "@/records/lib/recordTabStatus";
import { confirmUnsavedChanges, discardRecordBuffer } from "@/shared/utils/unsaved";
import { recordBuffersSettled, useWorkspace, type WorkspaceState } from "@/workspace/store";
import { tabEditors } from "./recordTabs";

export async function requestCloseFocusedBuffer() {
  const { activeRecordBufferKey: key, buffersPending } = useWorkspace.getState();
  if (buffersPending) await recordBuffersSettled();
  const state = useWorkspace.getState();
  if (state.activeRecordBufferKey !== key) return;
  return requestCloseRecordTab(key, state.recordPanes ? "focusedBuffer" : "tab");
}

/** Snapshot membership before discarding. Clearing a draft can immediately
 * make it share a tab with the other pane's saved record. */
export async function requestCloseRecordTab(key: string, reason: RecordCloseReason = "tab") {
  const closing = (state: WorkspaceState) => reason === "tab" ? tabEditors(state, key)
    : state.recordBuffers.filter((editor) => editor.key === key && state.activeRecordBufferKey === key);
  const editors = closing(useWorkspace.getState());
  if (!editors.length || !editors.every(recordTabCanClose)) return;
  const hasChanges = editors.some((editor) => editor.dirty || editor.kept.length > 0);
  if (hasChanges) {
    if (!await confirmUnsavedChanges(true)) return;
    if (reason === "focusedBuffer" && useWorkspace.getState().buffersPending) await recordBuffersSettled();
  }
  const state = useWorkspace.getState();
  const current = closing(state);
  if (current.length !== editors.length || current.some((editor, index) =>
    editor.key !== editors[index].key || !recordTabCanClose(editor))) return;
  for (const editor of editors) discardRecordBuffer(editor.key);
  state.closeRecordTab(editors.map((editor) => editor.key), reason);
}
