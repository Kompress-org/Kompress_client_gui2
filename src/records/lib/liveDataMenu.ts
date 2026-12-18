import { LinkMode } from "../../tables/lib/linkMode.ts";
import { normalizeRecordId, type RecordId } from "./openExactRecord.ts";
import { normalizeLinkStatus } from "./linkedRowInfo.ts";
import type { FormStateShape } from "./state.ts";
import type { DataMenuField } from "./recordViewPreference.ts";

export type LiveTarget = { column: string; table: string; id: RecordId };
export type LiveData = Record<string, string> | null;

export function liveTargets(form: FormStateShape, pins: readonly DataMenuField[], picking: boolean): LiveTarget[] {
  if (form.lookupsSuspended) return [];
  const columns = new Set(pins.map(pin => pin.linkColumn));
  return form.fields.flatMap((field, index) => {
    if (!field.isLink || (!picking && !columns.has(field.dataKey))) return [];
    // Only the server can resolve a projected link through frozen or copied intermediates.
    if (field.linkedValue) return [];
    if (field.linkMode === LinkMode.Copied || field.columnInfo?.link_mode === "copied") return [];
    const table = field.linkTargetTable ?? field.columnInfo?.link_target;
    const id = normalizeRecordId(form.values[index]);
    if (!table || !id) return [];
    const link = form.resolvedLinks?.[field.dataKey];
    if (link && String(link.id) === id && !["current", "superseded"].includes(normalizeLinkStatus(link.status))) return [];
    return [{ column: field.dataKey, table, id }];
  });
}

export function targetKey(target: LiveTarget) {
  return JSON.stringify([target.table, target.id]);
}

/** A read-only view for the menu. Never project new values into the draft or its baseline. */
export function liveMenuView(form: FormStateShape, targets: LiveTarget[], values: ReadonlyMap<string, LiveData>): FormStateShape {
  if (form.lookupsSuspended || !values.size) return form;
  const resolvedLinks = { ...form.resolvedLinks };
  const hydratedLinkData = { ...form.hydratedLinkData };
  for (const target of targets) {
    const data = values.get(targetKey(target));
    if (data === undefined) continue;
    const { column, id } = target;
    if (data === null) {
      resolvedLinks[column] = { id, status: "UNAVAILABLE" };
      delete hydratedLinkData[column];
    } else {
      delete resolvedLinks[column];
      hydratedLinkData[column] = { id, data };
    }
  }
  return { ...form, resolvedLinks, hydratedLinkData };
}
