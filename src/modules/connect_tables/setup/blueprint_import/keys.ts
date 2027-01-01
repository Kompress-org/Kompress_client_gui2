import type { Column, Connection, Group, Target } from "../../api";
import { nextKey, sameColumn, sameTable } from "../editing.ts";
import { mapReferences } from "./references.ts";

/** Pairs new items with saved ones, by the strictest rule first. Each item is used once. */
function pairUp<T>(saved: T[], next: T[], rules: ((saved: T, next: T) => boolean)[]): Map<T, T> {
  const pairs = new Map<T, T>();
  const free = new Set(saved);
  for (const rule of rules) {
    for (const item of next) {
      if (pairs.has(item)) continue;
      const match = [...free].find(old => rule(old, item));
      if (!match) continue;
      pairs.set(item, match);
      free.delete(match);
    }
  }
  return pairs;
}

const sameLink = (a?: Column | null, b?: Column | null) => a && b ? sameColumn(a, b) : !a === !b;

function samePath(a: Group, b: Group) {
  const [up, other] = [a.through ?? [], b.through ?? []];
  return sameLink(a.each, b.each) && sameLink(a.each_of, b.each_of)
    && up.length === other.length && up.every((link, i) => sameColumn(link, other[i]));
}

function sameMain(a: Group, b: Group) {
  const main = (group: Group) => group.targets.find(target => target.key === group.main)!;
  return sameTable(main(a).table, main(b).table);
}

/** New keys for `next`: those of the saved item it stands for, otherwise its own unless that one is taken. */
function rename<T extends { key: string }>(prefix: string, saved: T[], next: T[], pairs: Map<T, T>): Map<string, string> {
  const renamed = new Map<string, string>();
  const taken: { key: string }[] = [...saved];
  for (const item of next) {
    const key = pairs.get(item)?.key ?? (taken.some(other => other.key === item.key) ? nextKey(prefix, [...taken, ...next]) : item.key);
    renamed.set(item.key, key);
    taken.push({ key });
  }
  return renamed;
}

/**
 * Gives the parts and rows of an import the keys of the saved ones they replace. Started
 * reviews are stored under these keys, and the differences are shown by them.
 */
export function keepKeys(saved: Connection, next: Connection): Connection {
  const groups = pairUp(saved.groups, next.groups, [
    (a, b) => a.key === b.key && samePath(a, b) && sameMain(a, b),
    (a, b) => samePath(a, b) && sameMain(a, b),
    (a, b) => a.key === b.key && samePath(a, b),
  ]);
  const targets = new Map<Target, Target>();
  for (const [group, old] of groups) {
    const pairs = pairUp(old.targets, group.targets, [
      (a, b) => a.key === b.key && sameTable(a.table, b.table),
      (a, b) => sameTable(a.table, b.table),
      (a, b) => a.key === b.key,
    ]);
    pairs.forEach((match, target) => targets.set(target, match));
  }
  const parts = rename("part", saved.groups, next.groups, groups);
  const rows = rename("row", saved.groups.flatMap(group => group.targets), next.groups.flatMap(group => group.targets), targets);
  const mapped = mapReferences(next, { row: key => rows.get(key) ?? key });
  return { ...mapped, groups: mapped.groups.map(group => ({ ...group, key: parts.get(group.key)! })) };
}
