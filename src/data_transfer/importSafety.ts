import type { ImportDestinationColumn, ImportLinkMatch, ImportPreview } from "./api";

type Mapping = Record<string, number | null>;

export function importNeedsWarning(preview: Pick<ImportPreview, "ignoredPositions" | "missingRequired">) {
  return !!(preview.ignoredPositions.length || preview.missingRequired.length);
}

export function replacesCustomMapping(initial: Mapping, current: Mapping, next: Mapping) {
  return Object.keys(current).some(key => current[key] !== initial[key] && current[key] !== next[key]);
}

export function resetsImportOptions(destinations: Pick<ImportDestinationColumn, "key" | "moduleReference">[],
  defaults: Record<string, string>, matches: Record<string, ImportLinkMatch>) {
  return destinations.some(({ key, moduleReference }) => defaults[key] ||
    (matches[key] && matches[key].kind !== (moduleReference ? "key" : "id")));
}
