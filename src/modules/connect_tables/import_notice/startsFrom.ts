import type { Connection, Connections } from "../api";

// The same tables whose saved rows start a following connection on the server:
// its source and the rows below it.
export function startsFrom({ follow, source, groups }: Connection, table: string, global: boolean): boolean {
  if (!follow) return false;
  const rows = groups.filter(group => !group.each_of).flatMap(group => [group.each, ...(group.through ?? [])]);
  return [source, ...rows.map(column => column?.table)].some(item => item?.name === table && item.global === global);
}

// The connections an import into this table skips, and whether it skips more that the person may not see.
export function skipped(lists: Connections[], table: string, global: boolean): { names: string; hidden: boolean } {
  const started = lists.flatMap(({ connections }) => connections).filter(item => startsFrom(item, table, global));
  return {
    names: [...new Set(started.map(({ name }) => name))].join(", "),
    hidden: lists.some(({ hidden_starts }) => hidden_starts?.some(item => item.name === table && item.global === global)),
  };
}
