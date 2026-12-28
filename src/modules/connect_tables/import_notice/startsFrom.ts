import type { Connection } from "../api";

// The same tables whose saved rows start a following connection on the server:
// its source and the rows below it.
export function startsFrom({ follow, source, groups }: Connection, table: string, global: boolean): boolean {
  if (!follow) return false;
  const rows = groups.filter(group => !group.each_of).flatMap(group => [group.each, ...(group.through ?? [])]);
  return [source, ...rows.map(column => column?.table)].some(item => item?.name === table && item.global === global);
}
