import { translate as tr } from "@/i18n";
import { useWorkspace } from "@/stores/app";
import { hasSavingRecordBuffer, pendingRecordBufferCount } from "@/lib/workspaceUnsaved";
import { showErrorDialog } from "@/lib/errorDialog";
import { requestConfirm } from "@/lib/confirmService";
const discardHandlers = new Set<() => void>();
const recordDiscardHandlers = new Map<string, Set<() => void>>();
const recordPersistHandlers = new Map<string, Set<() => void>>();

export function registerUnsavedDiscardHandler(handler: () => void): () => void {
  discardHandlers.add(handler);
  return () => discardHandlers.delete(handler);
}

export function registerRecordBufferDiscardHandler(bufferKey: string, handler: () => void): () => void {
  const handlers = recordDiscardHandlers.get(bufferKey) ?? new Set<() => void>();
  handlers.add(handler);
  recordDiscardHandlers.set(bufferKey, handlers);
  return () => {
    const current = recordDiscardHandlers.get(bufferKey);
    current?.delete(handler);
    if (current?.size === 0) recordDiscardHandlers.delete(bufferKey);
  };
}

export function registerRecordBufferPersistHandler(bufferKey: string, handler: () => void): () => void {
  const handlers = recordPersistHandlers.get(bufferKey) ?? new Set<() => void>();
  handlers.add(handler);
  recordPersistHandlers.set(bufferKey, handlers);
  return () => {
    const current = recordPersistHandlers.get(bufferKey);
    current?.delete(handler);
    if (current?.size === 0) recordPersistHandlers.delete(bufferKey);
  };
}

export function persistRecordBuffers(): void {
  recordPersistHandlers.forEach((handlers) => handlers.forEach((handler) => handler()));
}

export function discardRecordBuffer(bufferKey: string): void {
  recordDiscardHandlers.get(bufferKey)?.forEach((handler) => handler());
  useWorkspace.getState().updateRecordBuffer(bufferKey, { dirty: false, saveError: "" });
}

export function hasUnsavedWorkspaceChanges(): boolean {
  return pendingRecordBufferCount(useWorkspace.getState().recordBuffers) > 0
    || document.querySelector("[data-dirty='true']") !== null;
}

export async function confirmUnsavedChanges(dirty: boolean): Promise<boolean> {
  if (!dirty) return true;
  return await requestConfirm({
    title: tr("gui-discard-unsaved-changes"),
    description: tr("dynamic-you-have-unsaved-changes-leave-this-record-and-discard-"),
    confirmLabel: tr("common-discard"),
    cancelLabel: tr("common-cancel"),
    destructive: true,
  });
}

export async function confirmDiscardUnsavedChanges(dirtyOverride?: boolean): Promise<boolean> {
  if (!await confirmLeaveUnsavedChanges(dirtyOverride)) return false;
  discardUnsavedChanges(dirtyOverride);
  return true;
}

export async function confirmLeaveUnsavedChanges(dirtyOverride?: boolean): Promise<boolean> {
  const buffers = useWorkspace.getState().recordBuffers;
  if (dirtyOverride === undefined && hasSavingRecordBuffer(buffers)) {
    showErrorDialog(tr("record-buffer-wait-for-save"), tr("msg-error"));
    return false;
  }
  const dirty = dirtyOverride ?? hasUnsavedWorkspaceChanges();
  if (!dirty) return true;
  return await confirmUnsavedChanges(dirty);
}

export function discardUnsavedChanges(dirtyOverride?: boolean): void {
  if (!(dirtyOverride ?? hasUnsavedWorkspaceChanges())) return;
  discardHandlers.forEach((handler) => handler());
  if (dirtyOverride !== undefined) return;
  recordDiscardHandlers.forEach((handlers) => handlers.forEach((handler) => handler()));
  useWorkspace.setState((state) => ({
    recordBuffers: state.recordBuffers.map((buffer) => ({ ...buffer, dirty: false, saveError: "" })),
  }));
}
