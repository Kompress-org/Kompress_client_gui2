import { translate as tr } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { hasSavingRecordBuffer, pendingRecordBufferCount } from "@/workspace/workspaceUnsaved";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import { requestConfirm } from "@/shared/utils/confirmService";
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

export { pageHasUnsavedChanges, waitForSavingBuffers };

export function hasUnsavedWorkspaceChanges(): boolean {
  return pendingRecordBufferCount(useWorkspace.getState().recordBuffers) > 0
    || document.querySelector("[data-dirty='true']") !== null;
}

export async function confirmUnsavedChanges(dirty: boolean, description?: string): Promise<boolean> {
  if (!dirty) return true;
  return await requestConfirm({
    title: tr("gui-discard-unsaved-changes"),
    description: description ?? tr("dynamic-you-have-unsaved-changes-leave-this-record-and-discard-"),
    confirmLabel: tr("common-discard"),
    cancelLabel: tr("common-cancel"),
    destructive: true,
  });
}

/** Edits on the page on screen that leaving it would lose. Record buffers keep theirs. */
const dirtyPageSelector = "[data-dirty='true']:not([data-record-page='true'] *)";

function pageHasUnsavedChanges(): boolean {
  return document.querySelector(dirtyPageSelector) !== null;
}

async function confirmPageDrafts(selector: string): Promise<boolean> {
  const drafts = document.querySelectorAll<HTMLElement>(selector);
  if (!drafts.length) return true;
  const description = drafts.length === 1 ? drafts[0].dataset.unsavedDescription : undefined;
  if (!await confirmUnsavedChanges(true, description)) return false;
  if (!description) return true;
  const current = document.querySelectorAll<HTMLElement>(selector);
  return current.length === 1 && current[0] === drafts[0] && current[0].dataset.unsavedDescription === description;
}

function waitForSavingBuffers(): boolean {
  if (!hasSavingRecordBuffer(useWorkspace.getState().recordBuffers)) return true;
  showErrorDialog(tr("record-buffer-wait-for-save"), tr("msg-error"));
  return false;
}

/** Also used when the page includes the discard warning in an action dialog. */
export function preparePageChange(): boolean {
  if (!waitForSavingBuffers()) return false;
  persistRecordBuffers();
  return true;
}

/** Leaving a page. Open record buffers stay open and keep their unsaved entries. */
export async function confirmDiscardUnsavedChanges(dirtyOverride?: boolean): Promise<boolean> {
  if (!await confirmLeaveUnsavedChanges(dirtyOverride)) return false;
  discardUnsavedChanges(dirtyOverride);
  return true;
}

export async function confirmLeaveUnsavedChanges(dirtyOverride?: boolean): Promise<boolean> {
  if (dirtyOverride !== undefined) return confirmUnsavedChanges(dirtyOverride);
  return preparePageChange() && confirmPageDrafts(dirtyPageSelector);
}

export function discardUnsavedChanges(dirtyOverride?: boolean): void {
  if (!(dirtyOverride ?? pageHasUnsavedChanges())) return;
  discardHandlers.forEach((handler) => handler());
}

/** Closing the whole workspace (sign-out, switching connection): record buffers are lost too. */
export async function confirmDiscardWorkspaceChanges(): Promise<boolean> {
  if (!await confirmLeaveWorkspace()) return false;
  discardWorkspaceChanges();
  return true;
}

export async function confirmLeaveWorkspace(): Promise<boolean> {
  if (!waitForSavingBuffers()) return false;
  if (pendingRecordBufferCount(useWorkspace.getState().recordBuffers) > 0) return confirmUnsavedChanges(true);
  return confirmPageDrafts("[data-dirty='true']");
}

export function discardWorkspaceChanges(): void {
  if (!hasUnsavedWorkspaceChanges()) return;
  discardHandlers.forEach((handler) => handler());
  recordDiscardHandlers.forEach((handlers) => handlers.forEach((handler) => handler()));
  useWorkspace.getState().dropKeptRows();
  useWorkspace.setState((state) => ({
    recordBuffers: state.recordBuffers.map((buffer) => ({ ...buffer, dirty: false, saveError: "" })),
  }));
}

/** Review draft loss in the same dialog as the action that would cause it. */
export function preparePageReview(): "blocked" | "dirty" | "clean" {
  if (!preparePageChange()) return "blocked";
  return pageHasUnsavedChanges() ? "dirty" : "clean";
}
