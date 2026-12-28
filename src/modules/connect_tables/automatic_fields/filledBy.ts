import type { Connection } from "../api";

/** The following connections that make the rows a child counter shows: they create them and fill in their link to this record. */
export function filledBy(connections: Connection[], child: { table: string; column: string }): string[] {
  const filling = connections.filter(({ follow, groups }) => follow && groups.some(({ targets }) => targets.some(
    ({ can_create, table, pairs }) => can_create && table.name === child.table && pairs.some(({ column }) => column.name === child.column),
  )));
  return [...new Set(filling.map(({ name }) => name))];
}
