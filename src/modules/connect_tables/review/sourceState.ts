import type { Group, LinkedRecord, Source, Table } from "../api";
import { sameTable } from "../setup/editing.ts";

export type SourceState =
  | { kind: "takenBy"; year: string }
  /** `year` is where it belongs when that is another one. */
  | { kind: "waiting"; year?: string }
  | { kind: "partial"; part: number; total: number; records: LinkedRecord[] }
  | { kind: "done"; records: LinkedRecord[] };

export function sourceState(source: Source): SourceState {
  if (source.taken_by) return { kind: "takenBy", year: source.taken_by };
  const part = source.linked + source.left_out;
  if (part === source.rows) return { kind: "done", records: source.records };
  if (!part) return source.other_year?.profile ? { kind: "waiting", year: source.other_year.profile } : { kind: "waiting" };
  return { kind: "partial", part, total: source.rows, records: source.records };
}

export function groupHeading(group: Group, main = group.targets.find(target => target.key === group.main)!) {
  return group.label || main.label || main.table.name;
}

export function recordHeading(groups: Group[], table: Table) {
  const group = groups.find(item => !item.each && item.link_back && sameTable(item.link_back.table, table));
  return group ? groupHeading(group) : table.name;
}
