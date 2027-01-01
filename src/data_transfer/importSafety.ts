import type { ImportContractChange, ImportDestinationColumn, ImportLinkMatch, ImportPreview } from "./api";

type Mapping = Record<string, number | null>;

export function importNeedsWarning(preview: Pick<ImportPreview, "ignoredPositions" | "missingRequired">) {
  return !!(preview.ignoredPositions.length || preview.missingRequired.length);
}

/** What happened to the table since its columns were read, or null when the import failed for another reason. */
export function importContractChange(cause: unknown): ImportContractChange | null {
  let error = cause;
  if (typeof error === "string") {
    try { error = JSON.parse(error); } catch { return null; }
  }
  if (typeof error !== "object" || error === null || !("kind" in error) || error.kind !== "import_contract" || !("change" in error)) return null;
  return error.change === "changed" || error.change === "replaced" ? error.change : null;
}

export function replacesCustomMapping(initial: Mapping, current: Mapping, next: Mapping) {
  return Object.keys(current).some(key => current[key] !== initial[key] && current[key] !== next[key]);
}

export function resetsImportOptions(destinations: Pick<ImportDestinationColumn, "key" | "moduleReference">[],
  defaults: Record<string, string>, matches: Record<string, ImportLinkMatch>) {
  return destinations.some(({ key, moduleReference }) => defaults[key] ||
    (matches[key] && matches[key].kind !== (moduleReference ? "key" : "id")));
}
