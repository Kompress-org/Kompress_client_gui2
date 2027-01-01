import type { Button, Column, Condition, Connection, Group, Match, Pair, Remember, Table, Target } from "../../api";

/** One thing the setup says. Switches are listed only while they are on. */
export type Setting =
  | { type: "name" | "part-name" | "row-name"; text: string }
  | { type: "source" | "table"; table: Table }
  | { type: "follow" | "seal-source" | "leave-out" | "create" | "suggest-last" }
  | { type: "condition"; condition: Condition }
  | { type: "year-dates"; columns: Column[] }
  | { type: "button"; button: Button }
  | { type: "path"; path: Pick<Group, "each" | "each_of" | "through"> }
  | { type: "main"; row: string }
  | { type: "link-back" | "reached-by" | "seal-date"; column: Column }
  | { type: "mapping" | "on-seal" | "on-issue"; pair: Pair }
  | { type: "find"; match: Match }
  | { type: "remember"; remember: Remember }
  | { type: "order"; items: (Group | Target)[] };

export type Change = { before?: Setting; after?: Setting };
/** Changes of the whole connection, of one part, or of one row in it. */
export type Section = { group?: Group; target?: Target; changes: Change[] };

export function kindOf({ before, after }: Change) {
  return !before ? "added" : !after ? "removed" : "changed";
}

// Renaming a table or column does not change what a connection does.
function plain(value: unknown, exact = false): unknown {
  if (Array.isArray(value)) return value.map(item => plain(item, exact));
  if (!value || typeof value !== "object") return value;
  let fields = Object.entries(value);
  if (!exact) {
    const { id, name } = value as Partial<Column>;
    if (name !== undefined && id !== undefined) fields = fields.filter(([key]) => key !== (id ? "name" : "id"));
    // The server ignores lock_empty. Everything else left out has its default.
    fields = fields.filter(([key, item]) => key !== "lock_empty" && item !== null && item !== undefined
      && item !== false && item !== "" && !(Array.isArray(item) && !item.length));
  }
  return Object.fromEntries(fields.sort(([a], [b]) => a < b ? -1 : 1)
    .map(([key, item]) => [key, plain(item, exact || key === "Fixed")]));
}

const fingerprint = (value: unknown) => JSON.stringify(plain(value));

/** Whether both do the same, whatever defaults they spell out. */
export function sameConnection(a: Connection, b: Connection) {
  return fingerprint(a) === fingerprint(b);
}

type Entry = { id: string; setting: Setting };

/** Entries that share an identity, such as two rules for the same columns, are told apart by their order. */
function entries(settings: (Entry | false | null | undefined)[]): Map<string, Setting> {
  const found = new Map<string, Setting>();
  for (const entry of settings) {
    if (!entry) continue;
    let id = entry.id;
    for (let i = 2; found.has(id); i++) id = `${entry.id} ${i}`;
    found.set(id, entry.setting);
  }
  return found;
}

const one = (setting: Setting): Entry => ({ id: setting.type, setting });
const columnId = (column: Column) => fingerprint(column);
const pairs = (type: "mapping" | "on-seal" | "on-issue", items: Pair[] = []) =>
  items.map(pair => ({ id: `${type} ${columnId(pair.column)}`, setting: { type, pair } }));

function connectionSettings(connection: Connection) {
  return entries([
    one({ type: "name", text: connection.name }),
    one({ type: "source", table: connection.source }),
    ...connection.conditions.map((condition): Entry => ({ id: `condition ${columnId(condition.column)}`, setting: { type: "condition", condition } })),
    connection.year_dates.length > 0 && one({ type: "year-dates", columns: connection.year_dates }),
    connection.follow && one({ type: "follow" }),
    connection.seal_source && one({ type: "seal-source" }),
    connection.button && one({ type: "button", button: connection.button }),
  ]);
}

function groupSettings({ each, each_of, through, ...group }: Group) {
  return entries([
    one({ type: "path", path: { each, each_of, through } }),
    !!group.label && one({ type: "part-name", text: group.label }),
    group.targets.length > 1 && one({ type: "main", row: group.main }),
    group.link_back && one({ type: "link-back", column: group.link_back }),
    group.can_leave_out && one({ type: "leave-out" }),
  ]);
}

function targetSettings(target: Target) {
  return entries([
    one({ type: "table", table: target.table }),
    !!target.label && one({ type: "row-name", text: target.label }),
    ...pairs("mapping", target.pairs),
    ...target.find.map((match): Entry => ({ id: `find ${match.pairs.map(pair => columnId(pair.column)).sort().join()}`, setting: { type: "find", match } })),
    target.suggest_last && one({ type: "suggest-last" }),
    target.can_create && one({ type: "create" }),
    ...pairs("on-seal", target.on_seal),
    target.seal_date && one({ type: "seal-date", column: target.seal_date }),
    ...pairs("on-issue", target.on_issue),
    target.remember && one({ type: "remember", remember: target.remember }),
    target.reached_by && one({ type: "reached-by", column: target.reached_by }),
  ]);
}

function changes(before = new Map<string, Setting>(), after = new Map<string, Setting>()): Change[] {
  const result: Change[] = [];
  for (const [id, setting] of after) {
    const old = before.get(id);
    if (!old || fingerprint(old) !== fingerprint(setting)) result.push({ before: old, after: setting });
  }
  for (const [id, setting] of before) if (!after.has(id)) result.push({ before: setting });
  return result;
}

/** Items of both by key, in the new order with the removed ones at the end. */
function byKey<T extends { key: string }>(before: T[] = [], after: T[] = []): { before?: T; after?: T }[] {
  return [
    ...after.map(item => ({ before: before.find(old => old.key === item.key), after: item })),
    ...before.filter(old => !after.some(item => item.key === old.key)).map(old => ({ before: old })),
  ];
}

/** Later parts and rows can use earlier ones, so their order matters. */
function order<T extends Group | Target>(before: T[] = [], after: T[] = []): Change[] {
  const kept = (items: T[], others: T[]) => items.filter(item => others.some(other => other.key === item.key));
  const [old, next] = [kept(before, after), kept(after, before)];
  return old.every((item, i) => item.key === next[i].key) ? []
    : [{ before: { type: "order", items: old }, after: { type: "order", items: next } }];
}

/** What saving `after` over `before` changes. */
export function differences(before: Connection, after: Connection): Section[] {
  const sections: Section[] = [{ changes: [
    ...changes(connectionSettings(before), connectionSettings(after)), ...order(before.groups, after.groups),
  ] }];
  for (const part of byKey(before.groups, after.groups)) {
    const group = (part.after ?? part.before)!;
    const [old, next] = [part.before?.targets, part.after?.targets];
    sections.push({ group, changes: [
      ...changes(part.before && groupSettings(part.before), part.after && groupSettings(part.after)), ...order(old, next),
    ] });
    for (const row of byKey(old, next)) {
      sections.push({ group, target: row.after ?? row.before,
        changes: changes(row.before && targetSettings(row.before), row.after && targetSettings(row.after)) });
    }
  }
  return sections.filter(section => section.changes.length > 0);
}
