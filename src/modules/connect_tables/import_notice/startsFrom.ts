import type { Connection, Connections, Group } from "../api";

function usageTables(groups: Group[]) {
  return groups.flatMap(group => group.targets.flatMap(target => target.pairs.flatMap(({ value: { kind } }) =>
    kind && "Remaining" in kind ? [kind.Remaining.via.table] : [])));
}

// The same tables whose saved rows start a following connection on the server.
export function startsFrom({ follow, source, groups }: Connection, table: string, global: boolean): boolean {
  if (!follow) return false;
  const rows = groups.filter(group => !group.each_of).flatMap(group => [group.each, ...(group.through ?? [])]);
  return [source, ...rows.map(column => column?.table), ...usageTables(groups)].some(item => item?.name === table && item.global === global);
}

// The connections an import into this table skips, and whether it skips more that the person may not see.
export function skipped(lists: Connections[], table: string, global: boolean): { names: string; hidden: boolean } {
  // Imports also recalculate remaining quantities, whichever side was imported.
  const started = lists.flatMap(({ connections }) => connections).filter(item =>
    startsFrom(item, table, global) && !usageTables(item.groups).length);
  return {
    names: [...new Set(started.map(({ name }) => name))].join(", "),
    hidden: lists.some(({ hidden_starts }) => hidden_starts?.some(item => item.name === table && item.global === global)),
  };
}
