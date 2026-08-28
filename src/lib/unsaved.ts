const discardHandlers = new Set<() => void>();

export function registerUnsavedDiscardHandler(handler: () => void): () => void {
  discardHandlers.add(handler);
  return () => discardHandlers.delete(handler);
}

export function confirmDiscardUnsavedChanges(dirtyOverride?: boolean): boolean {
  const dirty = dirtyOverride ?? document.querySelector("[data-dirty='true']") !== null;
  if (!dirty) return true;
  if (!window.confirm("You have unsaved changes. Leave this record and discard them?")) return false;
  discardHandlers.forEach((handler) => handler());
  return true;
}
