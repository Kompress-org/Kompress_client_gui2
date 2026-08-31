import { translate as tr } from "@/i18n";
const discardHandlers = new Set<() => void>();

export function registerUnsavedDiscardHandler(handler: () => void): () => void {
  discardHandlers.add(handler);
  return () => discardHandlers.delete(handler);
}

export function confirmUnsavedChanges(dirty: boolean): boolean {
  return !dirty || window.confirm(tr("dynamic-you-have-unsaved-changes-leave-this-record-and-discard-"));
}

export function confirmDiscardUnsavedChanges(dirtyOverride?: boolean): boolean {
  const dirty = dirtyOverride ?? document.querySelector("[data-dirty='true']") !== null;
  if (!dirty) return true;
  if (!confirmUnsavedChanges(dirty)) return false;
  discardHandlers.forEach((handler) => handler());
  return true;
}
