import type { Column, Condition, Connection, Group, Match, Pair, Remember, Table, Target, Value } from "../../api";

/** A connection that lacks something the server requires, such as the table of a row. */
export class IncompleteConnection extends Error {}

// A file can leave anything out. What is missing arrives as null.
function need<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new IncompleteConnection();
  return value;
}

// What a missing name means when saving: an error, a new link column or a new table.
export type Role = "existing" | "link-back" | "remember";
export type Visit = {
  table?: (table: Table, role: Role) => Table;
  column?: (column: Column, role: Role) => Column;
  // Keys of rows, where they are defined and wherever they are named.
  row?: (key: string) => string;
};

/**
 * Copies the connection with every table, column and row key passed through `visit`.
 * It walks the contract as the server does (`setup/references.rs`), so a column
 * without a table gets the one that its place implies.
 */
export function mapReferences(connection: Connection, visit: Visit): Connection {
  const source = need(connection.source);

  function table(item: Table, role: Role = "existing"): Table {
    return visit.table ? visit.table(need(item), role) : need(item);
  }
  function column(item: Column, owner?: Table, role: Role = "existing"): Column {
    const owned = { ...need(item), table: need(need(item).table ?? owner) };
    return visit.column ? visit.column(owned, role) : owned;
  }
  function row(key: string) {
    return key && visit.row ? visit.row(key) : key;
  }
  function conditions(items: Condition[]) {
    return items.map(item => ({ ...item, column: column(item.column, source) }));
  }
  function pairs(items: Pair[], owner: Table, role?: Role): Pair[] {
    return items.map(item => ({ ...item, column: column(item.column, owner, role), value: value(item.value) }));
  }
  function matches(items: Match[], owner: Table): Match[] {
    return items.map(item => ({ ...item, only_when: conditions(item.only_when), pairs: pairs(item.pairs, owner) }));
  }
  function value(item: Value): Value {
    const { only_when } = need(item);
    return { ...item, kind: kind(item.kind), ...(only_when && { only_when: conditions(only_when) }) };
  }
  function kind(k: Value["kind"]): Value["kind"] {
    // A value being edited has no kind yet.
    if (!k) return k;
    if ("Source" in k) return { Source: column(k.Source) };
    if ("Row" in k) return { Row: row(k.Row) };
    if ("Ask" in k) return { Ask: { ...k.Ask,
      ...(k.Ask.suggest_from && { suggest_from: row(k.Ask.suggest_from) }),
      ...(k.Ask.suggest_column && { suggest_column: column(k.Ask.suggest_column) }),
      ...(k.Ask.initial && { initial: value(k.Ask.initial) }) } };
    if ("Multiply" in k) return { Multiply: { left: value(k.Multiply.left), right: value(k.Multiply.right) } };
    if ("Divide" in k) return { Divide: { left: value(k.Divide.left), right: value(k.Divide.right) } };
    if ("First" in k) return { First: { values: k.First.values.map(value) } };
    if ("Lookup" in k) return { Lookup: { table: table(k.Lookup.table), find: matches(k.Lookup.find, k.Lookup.table) } };
    if ("Child" in k) {
      const via = column(k.Child.via);
      return { Child: { via, column: column(k.Child.column, via.table), find: matches(k.Child.find, via.table) } };
    }
    if ("Reduced" in k) {
      const via = column(k.Reduced.via);
      return { Reduced: { ...k.Reduced, via, amount: column(k.Reduced.amount),
        column: column(k.Reduced.column, via.table), find: matches(k.Reduced.find, via.table) } };
    }
    if ("Share" in k) return { Share: { amount: column(k.Share.amount, source), by: column(k.Share.by) } };
    if ("Remaining" in k) {
      const { amount, owner, item, used_item, used_amount } = k.Remaining;
      const via = column(k.Remaining.via);
      return { Remaining: { amount: column(amount, source), owner: column(owner, source), item: column(item, source), via,
        used_item: column(used_item, via.table), used_amount: column(used_amount, via.table) } };
    }
    return k;
  }
  function remember(memory: Remember): Remember {
    const owner = need(memory.table);
    return { ...memory, table: table(owner, "remember"), keys: pairs(memory.keys, owner, "remember"),
      row: column(memory.row, owner, "remember"),
      inputs: memory.inputs.map(input => ({ ...input, column: column(input.column, owner, "remember") })) };
  }
  function target(item: Target): Target {
    const own = need(item.table);
    return { ...item, key: row(item.key), table: table(own), find: matches(item.find, own), pairs: pairs(item.pairs, own),
      ...(item.on_seal && { on_seal: pairs(item.on_seal, own) }),
      ...(item.on_issue && { on_issue: pairs(item.on_issue, own) }),
      ...(item.seal_date && { seal_date: column(item.seal_date, own) }),
      ...(item.reached_by && { reached_by: column(item.reached_by) }),
      ...(item.remember && { remember: remember(item.remember) }) };
  }
  function group(item: Group): Group {
    const main = need(item.targets.find(one => one.key === item.main));
    return { ...item, main: row(item.main), targets: item.targets.map(target),
      ...(item.each && { each: column(item.each) }),
      ...(item.each_of && { each_of: column(item.each_of, source) }),
      ...(item.through && { through: item.through.map(link => column(link)) }),
      ...(item.link_back && { link_back: column(item.link_back, main.table, "link-back") }) };
  }

  const { button } = connection;
  return { ...connection, source: table(source), conditions: conditions(connection.conditions),
    year_dates: connection.year_dates.map(date => column(date, source)), groups: connection.groups.map(group),
    ...(button && { button: { ...button, on_success: pairs([need(button.on_success)], source)[0],
      ...(button.stock && { stock: { quantity: column(button.stock.quantity), owner: column(button.stock.owner) } }) } }) };
}
