import { LinkMode } from "../../tables/lib/linkMode.ts";
import { isCompanyTable } from "./companies.ts";
import { acceptsScriptOverride, applyCopiedValue, hasManualValue } from "./computedScripts.ts";
import { normalizeLinkStatus } from "./linkedRowInfo.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import { applyLinkHydration, isSuspendedLookupLink, recomputeUnsavedChanges, type FieldDefinition, type FormStateShape, type PendingLinkHydration } from "./state.ts";
import { linkProjectionUpdates, linkSelectedValue } from "./linkSuggestions.ts";

export type LinkVersion = {
  version: string | number;
  data: Record<string, string>;
  row_display_values: string[];
  /** Columns the server reports as changed against the saved version (set on `newer`). */
  changed_fields?: string[];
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

export function recordLookupsSuspended(response: any): boolean {
  return (response?.row ?? response)?.lookups_suspended === true;
}

function frozenProjection(state: FormStateShape, index: number) {
  const source = state.fields[index].linkedValue;
  return state.lookupsSuspended && source && !source.overridable
    && (source.mode ?? LinkMode.Lookup) === LinkMode.Lookup;
}

function projectedValue(value: string | undefined, projection?: FieldDefinition["linkedValue"]): string {
  const text = String(value ?? "");
  const aliases = projection?.optionAliases;
  return aliases && Object.hasOwn(aliases, text) ? aliases[text] : text;
}

export function applyLinkedSourceValues(state: FormStateShape, linkColumn: string, data: Record<string, string>, refreshCopies = false): void {
  const linkIndex = state.fields.findIndex((field) => field.dataKey === linkColumn);
  const sameRow = !!state.id && linkIndex >= 0 && state.values[linkIndex] === state.baselineValues?.[linkIndex];
  const restricted = sameRow && normalizeLinkStatus(state.resolvedLinks?.[linkColumn]?.status) === "restricted";
  state.fields.forEach((field, index) => {
    const source = field.linkedValue;
    if (source?.linkColumn === linkColumn && Object.hasOwn(data, source.sourceColumn)) {
      if (frozenProjection(state, index)) return;
      // Each copy can point at a different version from its parent link.
      if (sameRow && !refreshCopies && (source.mode === LinkMode.Copied || source.overridable)) return;
      // Restricted links supply display columns without the source's option metadata.
      if (restricted && !refreshCopies) {
        state.values[index] = state.baselineValues[index];
        return;
      }
      const copied = projectedValue(data[source.sourceColumn], source);
      if (source.overridable && applyCopiedValue(state, index, copied)) return;
      state.values[index] = copied;
    }
  });
}

/** A linked value that is itself a link shows the row its source link points to, as resolved in the source record. */
export function applyLinkedSourceLinks(state: FormStateShape, linkColumn: string, sourceLinks: Record<string, ResolvedLink>): void {
  const dataKeys = state.fields.map((field) => field.dataKey);
  state.fields.forEach((field, index) => {
    const source = field.linkedValue;
    if (!field.isLink || source?.linkColumn !== linkColumn || frozenProjection(state, index)) return;
    const link = sourceLinks[source.sourceColumn];
    if (!link?.saved || String(link.id) !== state.values[index]) return;
    const parts = link.saved.row_display_values ?? [];
    state.linkDisplayMap[index] = linkSelectedValue(parts) || state.values[index];
    state.hydratedLinkData = {
      ...state.hydratedLinkData,
      [field.dataKey]: { id: String(link.id), data: { ...link.saved.data } },
    };
    for (const [displayIndex, value] of linkProjectionUpdates(dataKeys, field.dataKey, parts)) {
      state.values[displayIndex] = value;
    }
    applyLinkedSourceValues(state, field.dataKey, link.saved.data);
  });
}

export function applyHydratedLinkResponse(state: FormStateShape, fieldIndex: number, id: string, response: any): boolean {
  if (isSuspendedLookupLink(state, fieldIndex)) return false;
  // A failed link stays as its bare id.
  if (!response || normalizeRecordId(state.values[fieldIndex]?.trim()) !== id || fieldIndex in state.linkDisplayMap) return false;
  try {
    const field = state.fields[fieldIndex];
    const data: Record<string, string> = response.row?.data ?? response.data ?? {};
    const normalizedData: Record<string, string> = {};
    for (const [key, value] of Object.entries(data)) normalizedData[key] = value == null ? "" : String(value);
    const parts: string[] = response.row_display_values ?? response.rowDisplayValues
      ?? (field.linkDisplayColumns ?? []).map((column) => normalizedData[column] ?? "");
    applyLinkHydration(state, fieldIndex, parts.length ? parts : [id]);
    state.hydratedLinkData = { ...state.hydratedLinkData, [field.dataKey]: { id, data: normalizedData } };
    applyLinkedSourceValues(state, field.dataKey, normalizedData);
    applyLinkedSourceLinks(state, field.dataKey, recordResolvedLinks(response));
    return true;
  } catch {
    return false;
  }
}

export function hydrateSavedLinks(state: FormStateShape): void {
  const dataKeys = state.fields.map((item) => item.dataKey);
  const hydrated = new Set<number>();
  for (let pass = 0; pass < Math.max(1, state.fields.length); pass += 1) {
    let changed = false;
    state.fields.forEach((field, index) => {
      if (!field.isLink || hydrated.has(index)) return;
      const link = state.resolvedLinks?.[field.dataKey];
      if (!link || String(link.id) !== state.values[index]) return;
      const parts = link.saved?.row_display_values ?? [];
      state.linkDisplayMap[index] = linkSelectedValue(parts) || state.values[index];
      for (const [displayIndex, value] of linkProjectionUpdates(dataKeys, field.dataKey, parts)) {
        state.values[displayIndex] = value;
      }
      if (link.saved) applyLinkedSourceValues(state, field.dataKey, link.saved.data);
      hydrated.add(index);
      changed = true;
    });
    if (!changed) break;
  }
}

export type HydratedLinkResult = {
  link: PendingLinkHydration;
  response: any;
};

/**
 * Merges asynchronously fetched link displays and projected `linked_value` fields into the latest
 * form state for the same row, without discarding unrelated edits made while the fetch was in flight.
 */
export function mergeHydratedLinks(
  previous: FormStateShape | null,
  target: Pick<FormStateShape, "profileName" | "tableName" | "id" | "rowRevision" | "fields">,
  fetched: readonly HydratedLinkResult[],
): FormStateShape | null {
  if (!previous) return previous;
  if (
    previous.profileName !== target.profileName
    || previous.tableName !== target.tableName
    || previous.id !== target.id
    || previous.rowRevision !== target.rowRevision
    || previous.fields !== target.fields
  ) {
    return previous;
  }
  const merged: FormStateShape = {
    ...previous,
    values: [...previous.values],
    linkDisplayMap: { ...previous.linkDisplayMap },
    hydratedLinkData: previous.hydratedLinkData,
  };
  let changed = false;
  const beforeValues = previous.values;
  const beforeDisplay = previous.linkDisplayMap;
  const beforeHydrated = previous.hydratedLinkData;
  hydrateSavedLinks(merged);
  for (const { link, response } of fetched) {
    if (applyHydratedLinkResponse(merged, link.fieldIndex, link.id, response)) {
      changed = true;
    }
  }
  if (!changed) {
    changed = merged.values.some((value, index) => value !== beforeValues[index])
      || Object.keys(merged.linkDisplayMap).some((key) => merged.linkDisplayMap[Number(key)] !== beforeDisplay[Number(key)])
      || merged.hydratedLinkData !== beforeHydrated;
  }
  if (!changed) return previous;
  recomputeUnsavedChanges(merged);
  return merged;
}

export function newerLinkedValues(state: FormStateShape) {
  return state.fields.filter((field) => field.isLink && field.linkMode === LinkMode.Copied && !field.linkedValue
    && !field.isComputed && (!acceptsScriptOverride(field) || hasManualValue(state.valueOverrides?.[field.dataKey]))
    && !isCompanyTable(field.linkTargetTable)).flatMap((field) => {
    const link = state.resolvedLinks?.[field.dataKey];
    const index = state.fields.indexOf(field);
    if (!link?.saved || !link.newer || String(link.id) !== state.values[index]) return [];
    if (normalizeLinkStatus(link.status) !== "superseded") return [];
    const values = new Map<string, { column: string; saved: string; latest: string }>();
    const compare = (source: string, label = source, copy?: string, projection?: FieldDefinition["linkedValue"]) => {
      if (!Object.hasOwn(link.newer!.data, source)) return;
      values.set(label, {
        column: label,
        saved: copy ?? projectedValue(link.saved!.data[source], projection),
        latest: projectedValue(link.newer!.data[source], projection),
      });
    };
    for (const column of field.linkDisplayColumns ?? []) compare(column);
    state.fields.forEach((candidate, i) => {
      const projection = candidate.linkedValue;
      if (projection?.linkColumn !== field.dataKey) return;
      // Two independent fields can copy the same source column at different versions.
      if (projection.mode === LinkMode.Copied || projection.overridable) {
        const saved = state.valueOverrides?.[candidate.dataKey]?.savedExpected ?? state.baselineValues?.[i];
        compare(projection.sourceColumn, candidate.dataKey, saved, projection);
      } else {
        compare(projection.sourceColumn);
      }
    });
    return [{
      linkColumn: field.dataKey,
      id: String(link.id),
      version: String(link.newer.version),
      values: [...values.values()],
    }];
  });
}

export type NewerLinkedValues = ReturnType<typeof newerLinkedValues>[number];

export function acceptLinkVersionData(linkColumn: string, id: string, version: string) {
  return { [linkColumn]: { id, version } };
}
