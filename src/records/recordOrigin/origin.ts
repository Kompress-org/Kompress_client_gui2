import { acceptsOverride } from "@/records/lib/computedScripts";
import { isCarryWritable, type FormStateShape } from "@/records/lib/state";
import { useWorkspace, type RecordBuffer } from "@/workspace/store";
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

type Entry = Pick<RecordBuffer, "profile" | "table" | "kept" | "newRecord" | "dirty" | "origin">;
/** The new entry of the table somebody typed into and has not saved yet. A table keeps only one. */
export function unfinishedEntry<Buffer extends Entry>(buffers: readonly Buffer[], profile: string, table: string) {
  return buffers.find(buffer => buffer.profile === profile && buffer.table === table
    && (buffer.newRecord && buffer.dirty || buffer.kept.some(({ row }) => row.kind === "new")));
}
const sameOrigin = (a: RecordOrigin | undefined, b: RecordOrigin) => !!a && a.path === b.path && a.column === b.column && a.value === b.value;

type NewRecord = { profile: string; table: string; values: Record<string, string>; origin: RecordOrigin };
/**
 * Shows a new entry of the table with the known values. An entry begun earlier for the same thing goes on instead. False when another
 * unfinished entry is in its place, so nothing typed there is lost.
 */
export function openNewRecord({ profile, table, values, origin }: NewRecord): boolean {
  const workspace = useWorkspace.getState();
  const unfinished = unfinishedEntry(workspace.recordBuffers, profile, table);
  if (unfinished && !sameOrigin(unfinished.origin, origin)) return false;
  const carry = unfinished ? undefined : { mappings: {}, sources: {}, filter: null, known: values, origin };
  return workspace.openRecordBuffer(profile, table, true, carry, undefined, origin.way);
}
