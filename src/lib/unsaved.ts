export function confirmDiscardUnsavedChanges(dirtyOverride?: boolean): boolean {
  const dirty = dirtyOverride ?? document.documentElement.getAttribute("data-dirty") === "true";
  if (!dirty) return true;
  return window.confirm("You have unsaved changes. Leave this record and discard them?");
}
