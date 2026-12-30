import { acceptsOverride } from "@/records/lib/computedScripts";
import { isCarryWritable, type FormStateShape } from "@/records/lib/state";
import { unfinishedEntry } from "@/records/lib/rowKey";
import { useWorkspace } from "@/workspace/store";
import type { Way } from "@/workspace/way/way";

/** What a new record is made for. Once it is saved the person goes back to `path`. */
export type RecordOrigin = {
  path: string;
  way: Way;
  /** What it is made for, in the words of the page it was opened from. */
  title: string;
  /** The link that makes the record belong to its origin. Without it the entry is an ordinary one. */
  column: string; value: string;
};
type Row = { id: string; fields: readonly { dataKey: string }[]; values: readonly string[] };

/** The origin of the shown row, as long as it is the new entry that still links to it. */
export function originOf(row: Row | null | undefined, origin: RecordOrigin | undefined) {
  if (!row || row.id || !origin) return undefined;
  const index = row.fields.findIndex(({ dataKey }) => dataKey === origin.column);
  return index >= 0 && row.values[index] === origin.value ? origin : undefined;
}

/** Where the person goes on. Without an empty field it is the first one they may change. */
export function firstEmptyField(form: FormStateShape) {
  const open = form.fields.flatMap((field, index) => isCarryWritable(form, index) && !acceptsOverride(field) ? [index] : []);
  return open.find(index => !form.values[index]) ?? open[0] ?? 0;
}

const sameOrigin = (a: RecordOrigin | undefined, b: RecordOrigin) => !!a && a.path === b.path && a.column === b.column && a.value === b.value;

type NewRecord = { profile: string; table: string; values: Record<string, string>; origin: RecordOrigin };

/** Whether the table already has an unfinished entry made for something else. */
export function hasOtherUnfinishedEntry({ profile, table, origin }: Omit<NewRecord, "values">): boolean {
  const unfinished = unfinishedEntry(useWorkspace.getState().recordBuffers, profile, table);
  return !!unfinished && !sameOrigin(unfinished.origin, origin);
}

/**
 * Shows a new entry of the table with the known values. An entry begun earlier for the same thing goes on instead. False when another
 * unfinished entry is in its place, so nothing typed there is lost.
 */
export function openNewRecord({ profile, table, values, origin }: NewRecord): boolean {
  const workspace = useWorkspace.getState();
  if (hasOtherUnfinishedEntry({ profile, table, origin })) return false;
  const carry = unfinishedEntry(workspace.recordBuffers, profile, table) ? undefined : { mappings: {}, sources: {}, filter: null, known: values, origin };
  return workspace.openRecordBuffer(profile, table, true, carry, undefined, origin.way);
}
