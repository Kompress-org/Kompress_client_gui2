import { LinkMode } from "../linkMode.ts";
import type { FormStateShape } from "./state.ts";
import { linkProjectionUpdates, linkSelectedValue } from "./linkSuggestions.ts";

export type LinkVersion = {
  version: string | number;
  data: Record<string, string>;
  row_display_values: string[];
};

export type ResolvedLink = {
  id: string | number;
  status: string | number;
  saved?: LinkVersion | null;
  newer?: LinkVersion | null;
};

export function recordResolvedLinks(response: any): Record<string, ResolvedLink> {
  return (response?.row ?? response)?.resolved_links ?? {};
}

export function applyLinkedSourceValues(state: FormStateShape, linkColumn: string, data: Record<string, string>): void {
  state.fields.forEach((field, index) => {
    const source = field.linkedValue;
    if (source?.linkColumn === linkColumn && Object.hasOwn(data, source.sourceColumn)) {
      state.values[index] = String(data[source.sourceColumn] ?? "");
    }
  });
}

/** A linked value that is itself a link shows the row its source link points to, as resolved in the source record. */
export function applyLinkedSourceLinks(state: FormStateShape, linkColumn: string, sourceLinks: Record<string, ResolvedLink>): void {
  const dataKeys = state.fields.map((field) => field.dataKey);
  state.fields.forEach((field, index) => {
    const source = field.linkedValue;
    if (!field.isLink || source?.linkColumn !== linkColumn) return;
    const link = sourceLinks[source.sourceColumn];
    if (!link?.saved || String(link.id) !== state.values[index]) return;
    const parts = link.saved.row_display_values ?? [];
    state.linkDisplayMap[index] = linkSelectedValue(parts) || state.values[index];
    for (const [displayIndex, value] of linkProjectionUpdates(dataKeys, field.dataKey, parts)) {
      state.values[displayIndex] = value;
    }
  });
}

export function hydrateSavedLinks(state: FormStateShape): void {
  state.fields.forEach((field, index) => {
    if (!field.isLink) return;
    const link = state.resolvedLinks?.[field.dataKey];
    if (!link || String(link.id) !== state.values[index]) return;
    const parts = link.saved?.row_display_values ?? [];
    state.linkDisplayMap[index] = linkSelectedValue(parts) || state.values[index];
    for (const [displayIndex, value] of linkProjectionUpdates(state.fields.map((item) => item.dataKey), field.dataKey, parts)) {
      state.values[displayIndex] = value;
    }
    if (link.saved) applyLinkedSourceValues(state, field.dataKey, link.saved.data);
  });
}

export function newerLinkedValues(state: FormStateShape) {
  return state.fields.filter((field) => field.isLink && field.linkMode === LinkMode.Copied && !field.linkedValue).flatMap((field) => {
    const link = state.resolvedLinks?.[field.dataKey];
    const index = state.fields.indexOf(field);
    if (!link?.saved || !link.newer || String(link.id) !== state.values[index]) return [];
    if (link.status !== 1 && link.status !== "SUPERSEDED") return [];
    const columns = new Set([
      ...(field.linkDisplayColumns ?? []),
      ...state.fields.filter((candidate) => candidate.linkedValue?.linkColumn === field.dataKey)
        .map((candidate) => candidate.linkedValue!.sourceColumn),
    ]);
    return [{
      linkColumn: field.dataKey,
      id: String(link.id),
      version: String(link.newer.version),
      values: [...columns].filter((column) => Object.hasOwn(link.newer!.data, column)).map((column) => ({
        column,
        saved: link.saved!.data[column] ?? "",
        latest: link.newer!.data[column] ?? "",
      })),
    }];
  });
}

export function acceptLinkVersionData(linkColumn: string, id: string, version: string) {
  return { [linkColumn]: { id, version } };
}
