import type { WorkspaceTable } from "@/workspace/workspaceCache";

export type FinderEntry = { name: string; profile: string; table: WorkspaceTable };

export type TableGroup = { kind: "pinned" | "template" | "module" | "other"; key: string; label: string };

export type FinderTable<E extends FinderEntry> = { entry: E; group: TableGroup; columns: string[] };

/** `column` is set when the table was found by that column. */
export type TableMatch = { rank: number; column?: string };

export type TableRow<E extends FinderEntry> =
  | { kind: "group"; key: string; group: TableGroup; count: number; open: boolean }
  | { kind: "table"; key: string; table: FinderTable<E>; match: TableMatch; grouped: boolean };

const GROUP_ORDER = { pinned: 0, template: 1, module: 2, other: 3 };

export function tableGroup(table: WorkspaceTable, translate: (key: string) => string, language: string): TableGroup {
  const group = table.group;
  if (group && "TemplateRootTable" in group) {
    return { kind: "template", key: `template:${group.TemplateRootTable}`, label: group.TemplateRootTable };
  }
  if (group && "Module" in group) {
    const { id, title, translations } = group.Module;
    return { kind: "module", key: `module:${id}`, label: Object.hasOwn(translations, language) ? translations[language] : title };
  }
  return { kind: "other", key: "other", label: translate("table-group-other") };
}

/** Text as a search compares it: without accents and in lower case. */
function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** How well a table fits the search, lower ranks first. Every word has to be found somewhere. */
export function matchTable<E extends FinderEntry>(table: FinderTable<E>, query: string): TableMatch | null {
  const name = fold(table.entry.name);
  const group = table.group.kind === "other" ? "" : fold(table.group.label);
  let rank = 0;
  let column: string | undefined;
  for (const word of fold(query).split(/\s+/).filter(Boolean)) {
    if (name.includes(word)) continue;
    if (group.includes(word)) {
      rank = Math.max(rank, 1);
      continue;
    }
    // One or two letters are found in a column of almost every table.
    column = word.length > 2 ? table.columns.find((column) => fold(column).includes(word)) : undefined;
    if (!column) return null;
    rank = 2;
  }
  return { rank, column };
}

function linksInto<E extends FinderEntry>(table: FinderTable<E>, names: ReadonlySet<string>): boolean {
  return (table.entry.table.depends_on ?? table.entry.table.dependsOn ?? []).some((link) => {
    const target = typeof link === "string" ? link : link.table_name ?? link.tableName ?? "";
    return target !== table.entry.name && names.has(target);
  });
}

/** The groups and tables to list, top to bottom. A search opens every group it finds something in. */
export function tableRows<E extends FinderEntry>(
  tables: FinderTable<E>[], query: string, isOpen: (group: TableGroup, tables: E[]) => boolean,
): TableRow<E>[] {
  type Found = { table: FinderTable<E>; match: TableMatch };
  const groups = new Map<string, { group: TableGroup; found: Found[]; rank: number }>();
  for (const table of tables) {
    const match = matchTable(table, query);
    if (!match) continue;
    const listed = groups.get(table.group.key) ?? { group: table.group, found: [], rank: match.rank };
    listed.found.push({ table, match });
    listed.rank = Math.min(listed.rank, match.rank);
    groups.set(table.group.key, listed);
  }

  const sorted = [...groups.values()].sort((left, right) => left.rank - right.rank
    || GROUP_ORDER[left.group.kind] - GROUP_ORDER[right.group.kind] || left.group.label.localeCompare(right.group.label));
  const grouped = sorted.some(({ group }) => group.kind !== "other");
  return sorted.flatMap(({ group, found }): TableRow<E>[] => {
    if (group.kind === "template" || group.kind === "module") {
      // The main table of a group is the one its other tables link to, so it goes first.
      const names = new Set(found.map(({ table }) => table.entry.name));
      const details = new Set(found.filter(({ table }) => linksInto(table, names)));
      found.sort((left, right) => left.match.rank - right.match.rank
        || Number(details.has(left)) - Number(details.has(right)) || left.table.entry.name.localeCompare(right.table.entry.name));
    } else if (group.kind === "other") {
      found.sort((left, right) => left.match.rank - right.match.rank || left.table.entry.name.localeCompare(right.table.entry.name));
    }
    const open = !grouped || !!query.trim() || isOpen(group, found.map(({ table }) => table.entry));
    const rows = open ? found.map(({ table, match }): TableRow<E> => (
      { kind: "table", key: `${group.key}:${table.entry.profile}:${table.entry.name}`, table, match, grouped })) : [];
    return grouped ? [{ kind: "group", key: group.key, group, count: found.length, open }, ...rows] : rows;
  });
}
