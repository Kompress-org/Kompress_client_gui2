export function confirmDiscardUnsavedChanges(): boolean {
  if (document.documentElement.getAttribute("data-dirty") !== "true") return true;
  return window.confirm("You have unsaved changes. Leave this record and discard them?");
}
