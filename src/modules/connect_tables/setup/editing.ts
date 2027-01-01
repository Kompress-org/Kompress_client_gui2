import { hasId, NO_ID } from "../../../shared/utils/int64.ts";
import type { Ask, Column, Condition, Connection, Group, Match, Pair, Remaining, Table, Target, Value } from "../api";

export const blankTable = (): Table => ({ id: NO_ID, name: "", global: false });
export const named = (table: Table, name = ""): Column => ({ table, name, id: NO_ID });
export const emptyPair = (table: Table): Pair => ({ column: named(table), value: { kind: null } });
export const fixedPair = (table: Table): Pair => ({ column: named(table), value: { kind: { Fixed: { kind: { Empty: {} } } } } });

export function configuredMatch(match: Match) {
  return match.only_when.length > 0 || match.pairs.some(({ column, value }) => {
    const kind = value.kind;
    return !!(hasId(column.id) || column.name || value.only_when?.length || kind &&
      (!("Fixed" in kind) || kind.Fixed.kind && !("Empty" in kind.Fixed.kind)));
  });
}

export function replace<T>(items: T[], index: number, item: T): T[] {
  return items.map((old, i) => i === index ? item : old);
}

export function sameTable(a: Table, b: Table) {
  return hasId(a.id) && hasId(b.id) ? a.id === b.id : a.global === b.global && a.name === b.name;
}

export type LinePath = { each: Column; through: Column[]; each_of?: Column; parent?: string };

export function linePaths(source: Table, fields: { column: Column; link?: string }[], follow = false): LinePath[] {
  const children = new Map<string, Column[]>();
  for (const { column, link } of fields) {
    if (!link || column.table.global !== source.global || sameTable(column.table, source)) continue;
    if (!children.has(link)) children.set(link, []);
    children.get(link)!.push(column);
  }
  const direct = children.get(source.name) ?? [];
  const paths: LinePath[] = direct.map(each => ({ each, through: [] }));
  const directTables = new Set(direct.map(column => column.table.name));
  // Extend the queue in breadth-first order, keeping distinct routes to the same table.
  for (const parent of paths) {
    const through = [parent.each, ...parent.through];
    for (const each of children.get(parent.each.table.name) ?? []) {
      if (directTables.has(each.table.name) || through.some(c => sameTable(c.table, each.table))) continue;
      paths.push({ each, through });
    }
  }
  if (follow) {
    for (const { column, link } of fields) {
      if (!link || !sameTable(column.table, source)) continue;
      for (const each of children.get(link) ?? []) {
        paths.push({ each, through: [], each_of: column, parent: link });
      }
    }
  }
  return paths;
}

export function linkedTableLabel(paths: LinePath[], each: Column, eachOf: Column) {
  const ambiguous = paths.some(path => path.each_of && sameColumn(path.each_of, eachOf)
    && sameTable(path.each.table, each.table) && !sameColumn(path.each, each));
  return ambiguous ? `${each.table.name} · ${each.name}` : each.table.name;
}

export function changeSource(connection: Connection, source: Table): Connection {
  if (sameTable(connection.source, source)) return connection;
  // The rules of a button name columns of the old source.
  const { button: _, ...rest } = connection;
  return { ...rest, source, conditions: [], groups: [], year_dates: [] };
}

// Only following connections can write on seal. Keep the editor draft intact until save succeeds.
export function connectionForSave(connection: Connection): Connection {
  const seals = connection.follow && connection.groups.some(group =>
    group.targets.some(target => target.on_seal?.length));
  const saved = connection.seal_source && !seals ? { ...connection, seal_source: false } : connection;
  return { ...saved, groups: connection.groups.map(group => ({
    ...group, targets: group.targets.map(target => ({
      ...target,
      ...(!connection.follow && (target.on_seal?.length || target.seal_date) ? { on_seal: [], seal_date: null } : {}),
    })),
  })) };
}

export function sameColumn(a: Column, b: Column) {
  return sameTable(a.table, b.table) && (hasId(a.id) && hasId(b.id) ? a.id === b.id : a.name === b.name);
}

export function hasRemaining(group: Group) {
  return group.targets.some(target => target.pairs.some(({ value }) => value.kind && "Remaining" in value.kind));
}

export function directFollow(connection: Connection, group: Group, target: Target) {
  return !!connection.follow && !connection.source.global && !target.table.global && connection.groups.length === 1
    && !group.each && !group.each_of && !group.through?.length
    && group.targets.length === 1 && group.main === target.key && target.can_create;
}

export function usageColumns(via = named(blankTable())) {
  return { via, used_item: named(via.table), used_amount: named(via.table) };
}

export function changeRemaining(value: Remaining, key: keyof Remaining, column: Column, linked: (column: Column) => string | undefined) {
  const next = { ...value, [key]: column };
  if (key === "owner" && sameColumn(column, value.item)) next.item = named(column.table);
  if (linked(next.owner) !== linked(value.owner) || linked(next.item) !== linked(value.item)) return { ...next, ...usageColumns() };
  if (key === "via") {
    if (!sameTable(column.table, value.via.table)) return { ...next, ...usageColumns(column) };
    if (sameColumn(column, value.used_item)) next.used_item = named(column.table);
  }
  return next;
}

export function usageLinks(source: Table, target: Table, owner: string | undefined, item: string | undefined,
  entries: { ref: Table; fields: { column: Column; link?: string }[] }[]) {
  if (!owner || !item) return [];
  return entries.flatMap(({ ref, fields }) => {
    if (ref.global || sameTable(ref, source) || sameTable(ref, target)) return [];
    return fields.filter(f => f.link === owner && fields.some(other => other !== f && other.link === item)).map(f => f.column);
  });
}

export function nextKey(prefix: string, items: { key: string }[]) {
  const keys = new Set(items.map(item => item.key));
  let i = 1;
  while (keys.has(prefix + i)) i++;
  return prefix + i;
}

export function newTarget(connection: Connection): Target {
  return { key: nextKey("row", connection.groups.flatMap(group => group.targets)), label: "",
    table: blankTable(), find: [], pairs: [], can_create: true };
}

export function earlierRows(connection: Connection, group: Group, target: Target) {
  return [
    ...connection.groups.slice(0, connection.groups.indexOf(group)).filter(part => !part.each).flatMap(part => part.targets),
    ...group.targets.slice(0, group.targets.indexOf(target)),
  ];
}

export function words(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export type SourceOption = { column: Column; via?: Column };
export type SourceSection = { label: string; options: SourceOption[] };

export function sourceSections(source: Table, { each, through = [] }: Pick<Group, "each" | "through">,
  fields: { column: Column }[], entries: { ref: Table; fields: { column: Column; link?: string }[] }[]): SourceSection[] {
  const path = each ? [each, ...through] : [];
  const sections: SourceSection[] = [...path.map(link => link.table), source].map(table => ({
    label: table.name,
    options: fields.filter(f => sameTable(f.column.table, table)).map(({ column }) => ({ column })),
  }));
  for (const entry of entries) {
    if (entry.ref.global !== source.global || sameTable(entry.ref, source)) continue;
    const links = entry.fields.filter(field => field.link === source.name);
    for (const { column: via } of links) {
      // The selected path already identifies a single row of this table.
      if (path.some(link => sameColumn(link, via))) continue;
      const options = entry.fields.filter(f => !sameColumn(f.column, via)).map(({ column }) => ({ column, via }));
      const label = links.length > 1 ? `${via.table.name} · ${via.name}` : via.table.name;
      if (options.length) sections.push({ label, options });
    }
  }
  return sections;
}

export function pickSource({ column, via }: SourceOption): Value {
  return via ? { kind: { Child: { via, column, find: [] } } } : { kind: { Source: column } };
}

export function asSource({ kind }: Value): SourceOption | undefined {
  if (kind && "Source" in kind) return { column: kind.Source };
  if (kind && "Child" in kind) return kind.Child;
}

export function sameSource(a: SourceOption, b: SourceOption) {
  return sameColumn(a.column, b.column) && (a.via && b.via ? sameColumn(a.via, b.via) : a.via === b.via);
}

// Match full names first, then a suffix such as "Name" in "Seller name".
// Leave ties and already assigned columns for the person to decide.
export function matchByName(pairs: Pair[], destinations: Column[]): Pair[] {
  const result = pairs.slice();
  for (const exact of [true, false]) {
    const free = destinations.filter(column => !result.some(pair => sameColumn(column, pair.column)));
    const guesses = result.map(({ column, value }) => {
      const selected = asSource(value);
      if (column.name || !selected) return;
      const source = words(selected.column.name);
      const matches = free.filter(destination => {
        const name = words(destination.name);
        return name && (exact ? name === source : source.endsWith(" " + name));
      });
      if (matches.length === 1) return matches[0];
    });
    guesses.forEach((column, i) => {
      if (column && guesses.indexOf(column) === guesses.lastIndexOf(column)) result[i] = { ...result[i], column };
    });
  }
  return result;
}

type Visit = {
  ask?: (ask: Ask) => Ask; table?: (table: Table) => Table; column?: (column: Column) => Column; row?: (key: string) => string;
};

// Copies a part, passing every question, table, column and row key in it through `visit`.
// A blueprint leaves out the table of a column where its place implies it. The defaults
// are those of the server.
export function mapPart(part: Group, source: Table, visit: Visit): Group {
  const { ask = item => item, table = item => item, row = key => key } = visit;
  function column(item: Column, owner?: Table): Column {
    const owned = item.table || !owner ? item : { ...item, table: owner };
    return visit.column ? visit.column(owned) : owned;
  }
  function conditions(items: Condition[]) {
    return items.map(item => ({ ...item, column: column(item.column, source) }));
  }
  function pairs(items: Pair[], owner: Table): Pair[] {
    return items.map(item => ({ ...item, column: column(item.column, owner), value: value(item.value) }));
  }
  function matches(items: Match[], owner: Table): Match[] {
    return items.map(item => ({ ...item, pairs: pairs(item.pairs, owner), only_when: conditions(item.only_when) }));
  }
  function childRows({ via, column: from, find }: { via: Column; column: Column; find: Match[] }) {
    return { via: column(via), column: column(from, via.table), find: matches(find, via.table) };
  }
  function value(v: Value): Value {
    return { ...v, kind: kind(v.kind), ...(v.only_when && { only_when: conditions(v.only_when) }) };
  }
  function question(q: Ask): Ask {
    return { ...q, ...(q.initial && { initial: value(q.initial) }), ...(q.suggest_from && { suggest_from: row(q.suggest_from) }),
      ...(q.suggest_column && { suggest_column: column(q.suggest_column) }) };
  }
  function kind(k: Value["kind"]): Value["kind"] {
    if (!k) return k;
    if ("Source" in k) return { Source: column(k.Source) };
    if ("Row" in k) return { Row: row(k.Row) };
    // One review question can occur in more than one calculation, including a lookup.
    if ("Ask" in k) return { Ask: question(ask(k.Ask)) };
    if ("First" in k) return { First: { values: k.First.values.map(value) } };
    if ("Multiply" in k) return { Multiply: { left: value(k.Multiply.left), right: value(k.Multiply.right) } };
    if ("Divide" in k) return { Divide: { left: value(k.Divide.left), right: value(k.Divide.right) } };
    if ("Lookup" in k) return { Lookup: { table: table(k.Lookup.table), find: matches(k.Lookup.find, k.Lookup.table) } };
    if ("Child" in k) return { Child: childRows(k.Child) };
    if ("Reduced" in k) return { Reduced: { ...k.Reduced, ...childRows(k.Reduced), amount: column(k.Reduced.amount) } };
    if ("Share" in k) return { Share: { amount: column(k.Share.amount, source), by: column(k.Share.by) } };
    if ("Remaining" in k) {
      const { amount, owner, item, via, used_item, used_amount } = k.Remaining;
      return { Remaining: { amount: column(amount, source), owner: column(owner, source), item: column(item, source),
        via: column(via), used_item: column(used_item, via.table), used_amount: column(used_amount, via.table) } };
    }
    return k;
  }
  function target(item: Target): Target {
    const { table: own, on_seal, on_issue, seal_date, reached_by, remember } = item;
    return { ...item, key: row(item.key), table: table(own), find: matches(item.find, own), pairs: pairs(item.pairs, own),
      ...(on_seal && { on_seal: pairs(on_seal, own) }), ...(on_issue && { on_issue: pairs(on_issue, own) }),
      ...(seal_date && { seal_date: column(seal_date, own) }), ...(reached_by && { reached_by: column(reached_by) }),
      ...(remember && { remember: { table: table(remember.table), keys: pairs(remember.keys, remember.table),
        row: column(remember.row, remember.table),
        inputs: remember.inputs.map(input => ({ ...input, column: column(input.column, remember.table) })) } }) };
  }
  const { each, each_of, through, link_back } = part;
  return { ...part, main: row(part.main), targets: part.targets.map(target),
    ...(each && { each: column(each) }), ...(each_of && { each_of: column(each_of, source) }),
    ...(through && { through: through.map(link => column(link)) }),
    ...(link_back && { link_back: column(link_back, mainRow(part)?.table) }) };
}

export function mainRow(part: Group) {
  return part.targets.find(target => target.key === part.main);
}

export function mapQuestions(group: Group, update: (ask: Ask) => Ask): Group {
  return mapPart(group, blankTable(), { ask: update });
}

export function questions(group: Group) {
  const byKey = new Map<string, Ask>();
  mapQuestions(group, ask => {
    byKey.set(ask.key, ask);
    return ask;
  });
  return [...byKey.values()];
}

export function memoryTable(target: Target, table: Table, keepNames: boolean) {
  const memory = target.remember;
  const inTable = (column?: Column) => named(table, keepNames ? column?.name : "");
  return { table, row: inTable(memory?.row),
    keys: memory?.keys.map(pair => ({ ...pair, column: inTable(pair.column) })) ?? [emptyPair(table)],
    inputs: memory?.inputs.map(input => ({ ...input, column: inTable(input.column) })) ?? [] };
}
