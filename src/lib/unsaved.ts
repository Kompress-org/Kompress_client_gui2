export function confirmDiscardUnsavedChanges(dirtyOverride?: boolean): boolean {
  const dirty = dirtyOverride ?? document.querySelector("[data-dirty='true']") !== null;
  if (!dirty) return true;
  return window.confirm("You have unsaved changes. Leave this record and discard them?");
}
