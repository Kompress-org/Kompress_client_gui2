import type { Int64 } from "../../shared/utils/int64.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import { isCompanyTable } from "./companies.ts";
import { acceptsScriptOverride, applyCopiedValue, hasManualValue } from "./computedScripts.ts";
import { acceptedLinkValues, canPinLinkedColumn, normalizeLinkStatus } from "./linkedRowInfo.ts";
import { normalizeRecordId } from "./openExactRecord.ts";
import { applyLinkHydration, canHydrateLiveLink, isSuspendedLookupLink, recomputeUnsavedChanges, type FormStateShape, type PendingLinkHydration } from "./state.ts";
import { linkProjectionUpdates, linkSelectedValue } from "./linkSuggestions.ts";

/** The values of a linked record as one observation of it. */
export type ResolvedLinkValues = {
  /** Revision of the linked record these values were read at. Equal revisions do not prove equal values. */
  source_revision: Int64;
  live?: boolean;
  links?: Record<string, ResolvedLinkValues>;
  data: Record<string, string>;
  row_display_values: string[];
};

/** Other values to take over. Accepting them names their `source_revision`. */
export type ResolvedLinkUpdate = Omit<ResolvedLinkValues, "live" | "links"> & {
  /** Columns the server reports as changed against the accepted values. */
  changed_fields?: string[];
};

export type ResolvedLink = {
  id: string | number;
  status: string | number;
  /** Values that count now. */
  effective?: ResolvedLinkValues | null;
  /** Values the person took over. */
  accepted?: ResolvedLinkValues | null;
  available_update?: ResolvedLinkUpdate | null;
};

export function recordResolvedLinks(response: any): Record<string, ResolvedLink> {
  return (response?.row ?? response)?.resolved_links ?? {};
}

export function recordLookupsSuspended(response: any): boolean {
  return (response?.row ?? response)?.lookups_suspended === true;
}

export function recordReviewToken(response: any): string | undefined {
  const token = (response?.row ?? response)?.version_review_token;
  return typeof token === "string" && token ? token : undefined;
}

function frozenProjection(state: FormStateShape, index: number) {
  const source = state.fields[index].linkedValue;
  return state.lookupsSuspended && source && !source.overridable
    && (source.mode ?? LinkMode.Lookup) === LinkMode.Lookup;
}

export function applyLinkedSourceValues(state: FormStateShape, linkColumn: string, data: Record<string, string>, refreshCopies = false): void {
  const linkIndex = state.fields.findIndex((field) => field.dataKey === linkColumn);
  const sameRow = !!state.id && linkIndex >= 0 && state.values[linkIndex] === state.baselineValues?.[linkIndex];
  state.fields.forEach((field, index) => {
    const source = field.linkedValue;
    if (source?.linkColumn === linkColumn && Object.hasOwn(data, source.sourceColumn)) {
      if (frozenProjection(state, index)) return;
      // Each field can keep an accepted value of its own.
      if (sameRow && !refreshCopies && (source.mode === LinkMode.Copied || source.overridable)) return;
      const copied = String(data[source.sourceColumn] ?? "");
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
    if (!link?.effective || String(link.id) !== state.values[index]) return;
    const parts = link.effective.row_display_values ?? [];
    state.linkDisplayMap[index] = linkSelectedValue(parts) || state.values[index];
    state.hydratedLinkData = {
      ...state.hydratedLinkData,
      [field.dataKey]: { id: String(link.id), data: { ...link.effective.data } },
    };
    for (const [displayIndex, value] of linkProjectionUpdates(dataKeys, field.dataKey, parts)) {
      state.values[displayIndex] = value;
    }
    applyLinkedSourceValues(state, field.dataKey, link.effective.data);
  });
}

export function applyHydratedLinkResponse(state: FormStateShape, fieldIndex: number, id: string, response: any): boolean {
  if (!response || !canHydrateLiveLink(state, fieldIndex) || normalizeRecordId(state.values[fieldIndex]) !== id) return false;
  try {
    const field = state.fields[fieldIndex];
    const data: Record<string, string> = response.row?.data ?? response.data ?? {};
    const normalizedData: Record<string, string> = {};
    for (const [key, value] of Object.entries(data)) normalizedData[key] = value == null ? "" : String(value);
    const parts: string[] = response.row_display_values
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
      const parts = link.effective?.row_display_values ?? [];
      state.linkDisplayMap[index] = linkSelectedValue(parts) || state.values[index];
      for (const [displayIndex, value] of linkProjectionUpdates(dataKeys, field.dataKey, parts)) {
        state.values[displayIndex] = value;
      }
      if (link.effective) applyLinkedSourceValues(state, field.dataKey, link.effective.data);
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

export function newerLinkedValues(state: FormStateShape, purpose: "notice" | "review" = "notice") {
  return state.fields.filter((field) => field.isLink && !field.linkedValue
    && !field.isComputed && (!acceptsScriptOverride(field) || hasManualValue(state.valueOverrides?.[field.dataKey]))
    && !isCompanyTable(field.linkTargetTable)).flatMap((field) => {
    const link = state.resolvedLinks?.[field.dataKey];
    const index = state.fields.indexOf(field);
    const update = link?.available_update;
    if (!link?.effective || !update || isSuspendedLookupLink(state, index)) return [];
    const status = normalizeLinkStatus(link.status);
    const superseded = status === "superseded";
    if (!superseded && (purpose !== "review" || status !== "current")) return [];
    // The form hydrates from the visible row. Review always starts at the accepted value.
    const accepted = acceptedLinkValues(link, state.values[index]);
    const revision = normalizeRecordId(update.source_revision);
    if (!accepted || !revision) return [];
    const values = new Map<string, { column: string; saved: string; latest: string }>();
    const compare = (source: string, label = source, copy?: string) => {
      if (!Object.hasOwn(update.data, source)) return;
      values.set(label, {
        column: label,
        saved: copy ?? (Object.hasOwn(accepted.data, source) ? accepted.data[source] : ""),
        latest: update.data[source] ?? "",
      });
    };
    for (const column of field.linkDisplayColumns ?? []) compare(column);
    const projected = new Set<string>();
    state.fields.forEach((candidate, i) => {
      const projection = candidate.linkedValue;
      if (projection?.linkColumn !== field.dataKey) return;
      projected.add(projection.sourceColumn);
      // Each field can accept a different value from the same source column.
      if (projection.mode === LinkMode.Copied || projection.overridable) {
        const saved = state.valueOverrides?.[candidate.dataKey]?.savedExpected ?? state.baselineValues?.[i];
        compare(projection.sourceColumn, candidate.dataKey, saved);
      } else {
        compare(projection.sourceColumn);
      }
    });
    const changed = update.changed_fields ?? [];
    for (const column of changed) {
      if (!projected.has(column)) compare(column);
    }
    // Balance changes are intentionally omitted from notifications. Show them
    // when the user explicitly reviews everything the refresh would accept.
    if (purpose === "review") {
      for (const [column, latest] of Object.entries(update.data)) {
        if (!projected.has(column) && canPinLinkedColumn("", column, {}) && accepted.data[column] !== latest) compare(column);
      }
    }
    // Each copied field can accept its source on its own. Once all of them did, nothing is left to announce.
    const settled = changed.length > 0 && changed.every((column) => projected.has(column))
      && [...values.values()].every((value) => value.saved === value.latest);
    const notify = superseded && !settled;
    if (!notify && purpose !== "review") return [];
    return [{
      notify,
      linkColumn: field.dataKey,
      id: String(link.id),
      revision,
      values: [...values.values()],
    }];
  });
}

export type NewerLinkedValues = ReturnType<typeof newerLinkedValues>[number];

/** The instruction to take over the reviewed values of a linked record. */
export function acceptLinkRevisionData(linkColumn: string, id: string, revision: Int64) {
  return { [linkColumn]: { id, revision } };
}
