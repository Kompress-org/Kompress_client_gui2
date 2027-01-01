import { hasId, NO_ID } from "../../../../shared/utils/int64.ts";
import type { Column, Connection, Group, Table } from "../../api";
import { mainRow, mapPart } from "../editing.ts";

// The server compares names without regard to case, too.
const sameName = (a: string, b: string) => a.normalize("NFKC").toLowerCase() === b.normalize("NFKC").toLowerCase();

/**
 * Points a connection from a file at the tables and columns of this profile. What is missing keeps
 * its name without an id, so it can be replaced in the editor and the server refuses it until then.
 * Saving would create a missing link back or table of remembered choices, so these are left out.
 */
export function resolveConnection(file: Connection, tables: { ref: Table; fields: { column: Column }[] }[]) {
  const missing = new Set<string>();
  // Ids in the file belong to another database.
  const find = ({ name, global }: Table) => tables.find(item => item.ref.global === !!global && sameName(item.ref.name, name));

  function table(item: Table): Table {
    const known = find(item);
    if (!known) missing.add(item.name);
    return known?.ref ?? { ...item, id: NO_ID };
  }
  function column(item: Column): Column {
    const known = find(item.table);
    const field = known?.fields.find(field => sameName(field.column.name, item.name));
    if (known && !field) missing.add(`${known.ref.name} · ${item.name}`);
    return field?.column ?? { ...item, id: NO_ID, table: table(item.table) };
  }
  const own = (item: Column) => column({ ...item, table: item.table ?? file.source });

  const groups = file.groups.map(item => {
    if (!mainRow(item)) throw new Error("A part of the connection has no main row");
    const part = mapPart(item, file.source, { table, column });
    return { ...part, link_back: hasId(part.link_back?.id) ? part.link_back : null, targets: part.targets.map(target => (
      { ...target, remember: hasId(target.remember?.table.id) ? target.remember : null })) };
  });
  const { button } = file;
  const connection: Connection = { ...file, source: table(file.source), groups, year_dates: file.year_dates.map(own),
    conditions: file.conditions.map(item => ({ ...item, column: own(item.column) })),
    button: button && { ...button, on_success: { ...button.on_success, column: own(button.on_success.column) },
      stock: button.stock && { quantity: column(button.stock.quantity), owner: column(button.stock.owner) } } };
  return { connection, missing: [...missing] };
}

/** Renames items that do the same as a saved one, unless that one is still there under its own key. */
function takeKeys<T extends { key: string }>(keys: Map<string, string>, saved: T[], next: T[], does: (item: T) => unknown) {
  for (const item of next) {
    if (saved.some(old => old.key === item.key)) continue;
    const match = saved.find(old => does(old) === does(item) && ![...keys.values()].includes(old.key));
    if (match) keys.set(item.key, match.key);
  }
}

/**
 * Parts and rows that write the same table along the same path take over the saved keys. Started
 * reviews are stored under these keys, and the differences are found by them.
 */
export function keepKeys(saved: Connection, next: Connection): Connection {
  const route = (part: Group) => [part.each, part.each_of, ...(part.through ?? []), mainRow(part)?.table].map(item => item?.id).join();
  const parts = new Map(next.groups.map(({ key }) => [key, key] as const));
  takeKeys(parts, saved.groups, next.groups, route);
  const rows = new Map(next.groups.flatMap(part => part.targets).map(({ key }) => [key, key] as const));
  for (const part of next.groups) {
    const old = saved.groups.find(item => item.key === parts.get(part.key));
    takeKeys(rows, old?.targets ?? [], part.targets, row => row.table.id);
  }
  return { ...next, groups: next.groups.map(part => (
    { ...mapPart(part, next.source, { row: key => rows.get(key) ?? key }), key: parts.get(part.key)! })) };
}
