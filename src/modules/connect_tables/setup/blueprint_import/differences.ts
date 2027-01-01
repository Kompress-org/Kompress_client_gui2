import { hasId } from "../../../../shared/utils/int64.ts";
import type { Connection, Group, Pair, Target } from "../../api";

/** A field of the connection, or one entry of a list in it. `before` or `after` is missing when it was added or removed. */
export type Change = { field: string; before?: any; after?: any };
/** Changes of the whole connection, of one part, or of one row in it. */
export type Section = { group?: Group; target?: Target; changes: Change[] };

// The entries of these lists are found by their columns, in any order.
const LISTS = ["conditions", "pairs", "find", "on_seal", "on_issue"];
const SKIPPED = ["key", "profile", "revision", "groups", "targets"];

/** Equal when two values do the same. Defaults can be left out, and a renamed table or column stays the same one. */
function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    // Marked, so that it never equals a fixed text with the same digits.
    if (item.name && hasId(item.id)) return `#${item.id}`;
    return Object.fromEntries(Object.entries(item)
      .filter(([, part]) => part !== null && part !== false && !(Array.isArray(part) && !part.length)).sort());
  });
}

function settings(item: Connection | Group | Target | undefined) {
  const found = new Map<string, { field: string; value: any }>();
  function add(field: string, value: any, id = field) {
    while (found.has(id)) id += "+";
    found.set(id, { field, value });
  }
  for (const [field, value] of Object.entries(item ?? {})) {
    if (LISTS.includes(field)) {
      for (const entry of value ?? []) add(field, entry, field + fingerprint(entry.column ?? entry.pairs.map((pair: Pair) => pair.column)));
    } else if (!SKIPPED.includes(field) && value && value.length !== 0) add(field, value);
  }
  return found;
}

function changes(before?: Connection | Group | Target, after?: Connection | Group | Target): Change[] {
  const [old, next] = [settings(before), settings(after)];
  return [...new Set([...next.keys(), ...old.keys()])].flatMap(id => {
    const [a, b] = [old.get(id), next.get(id)];
    return a && b && fingerprint(a.value) === fingerprint(b.value) ? [] : [{ field: (b ?? a)!.field, before: a?.value, after: b?.value }];
  });
}

/** Items of both by their key, the removed ones last. */
function byKey<T extends { key: string }>(before: T[] = [], after: T[] = []) {
  const keys = new Set([...after, ...before].map(item => item.key));
  return [...keys].map(key => [before.find(item => item.key === key), after.find(item => item.key === key)] as const);
}

/** Later parts and rows can use earlier ones, so their order is a setting, too. */
function order<T extends { key: string }>(before: T[] = [], after: T[] = []): Change[] {
  const kept = (items: T[], others: T[]) => items.filter(item => others.some(other => other.key === item.key));
  const [old, next] = [kept(before, after), kept(after, before)];
  return old.some((item, i) => item.key !== next[i].key) ? [{ field: "order", before: old, after: next }] : [];
}

/** What saving `after` over `before` changes. */
export function differences(before: Connection, after: Connection): Section[] {
  const sections: Section[] = [{ changes: [...changes(before, after), ...order(before.groups, after.groups)] }];
  for (const [old, next] of byKey(before.groups, after.groups)) {
    const group = next ?? old;
    sections.push({ group, changes: [...changes(old, next), ...order(old?.targets, next?.targets)] });
    for (const [oldRow, row] of byKey(old?.targets, next?.targets)) sections.push({ group, target: row ?? oldRow, changes: changes(oldRow, row) });
  }
  return sections.filter(section => section.changes.length > 0);
}
