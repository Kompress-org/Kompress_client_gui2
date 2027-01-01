import type { Column, Connection, Table } from "../../api";
import { IncompleteConnection, mapReferences } from "./references.ts";

export type KnownTable = { ref: Table; columns: Column[] };

// The server compares names without regard to case, too.
function byName<T>(items: T[], name: string, nameOf: (item: T) => string): T | undefined {
  const folded = (text: string) => text.normalize("NFKC").toLowerCase();
  return items.find(item => nameOf(item) === name) ?? items.find(item => folded(nameOf(item)) === folded(name));
}

/** The table of this profile with the name used in the file. Ids in the file belong to another database. */
export function findTable<T extends { ref: Table }>(tables: T[], { name, global }: Table): T | undefined {
  return byName(tables.filter(item => item.ref.global === !!global), name, item => item.ref.name);
}

/** Every table whose columns the connection names. */
export function usedTables(connection: Connection): Table[] {
  const used = new Map<string, Table>();
  const add = (table: Table) => {
    used.set(`${!!table.global} ${table.name}`, table);
    return table;
  };
  mapReferences(connection, { table: add, column: column => {
    add(column.table);
    return column;
  } });
  return [...used.values()];
}

function repeats(keys: string[]) {
  return keys.some(key => !key) || new Set(keys).size < keys.length;
}

/**
 * Points the connection at the tables and columns of this profile. What is not here
 * keeps its name without an id. Saving would create a missing link back or table of
 * remembered choices, so these are left out instead and returned in `leftOut`.
 */
export function resolveConnection(connection: Connection, tables: KnownTable[]): { connection: Connection; leftOut: string[] } {
  const targets = connection.groups.flatMap(group => group.targets);
  if (repeats(connection.groups.map(group => group.key)) || repeats(targets.map(target => target.key))) throw new IncompleteConnection();

  const table = (item: Table): Table => findTable(tables, item)?.ref ?? { id: 0, name: item.name, global: !!item.global };
  const resolved = mapReferences(connection, { table, column: ({ table: owner, name }) => {
    const known = findTable(tables, owner);
    return known && byName(known.columns, name, column => column.name) || { table: table(owner), id: 0, name };
  } });

  const leftOut = new Set<string>();
  const groups = resolved.groups.map(group => {
    const { link_back } = group;
    if (link_back && !link_back.id) leftOut.add(`${link_back.table.name} · ${link_back.name}`);
    return { ...group, link_back: link_back?.id ? link_back : null, targets: group.targets.map(target => {
      const { remember } = target;
      if (remember && !remember.table.id) leftOut.add(remember.table.name);
      return { ...target, remember: remember?.table.id ? remember : null };
    }) };
  });
  return { connection: { ...resolved, groups }, leftOut: [...leftOut] };
}

/** Tables and columns this profile lacks, so the server would refuse to save the connection. */
export function missingReferences(connection: Connection): string[] {
  const missing = new Set<string>();
  mapReferences(connection, {
    table: (table, role) => {
      if (table.name && !table.id && role !== "remember") missing.add(table.name);
      return table;
    },
    column: (column, role) => {
      // Editing can still name a new link back or a new table to remember choices in.
      const created = role === "link-back" || role === "remember" && !column.table.id;
      if (!created && column.table.name && !column.table.id) missing.add(column.table.name);
      else if (!created && column.name && !column.id) missing.add(`${column.table.name} · ${column.name}`);
      return column;
    },
  });
  return [...missing];
}
