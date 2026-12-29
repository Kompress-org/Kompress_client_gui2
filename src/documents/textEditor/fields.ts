import type { TextTemplateAttachment, TextTemplateTag } from "../api";
import { fieldScope, parentScope, pathSegments, startTable, startTables, textColumnCompletion, type TextSourceTable } from "../lib/invoiceHydration.ts";

export function scopeAt(tags: TextTemplateTag[], position: number): string {
  let scope = "";
  for (const tag of tags) {
    if (tag.to > position) break;
    if (tag.kind === "open") scope = tag.path;
    if (tag.kind === "close") scope = parentScope(tag.path) ?? "";
  }
  return scope;
}

export type FieldSources = {
  profile: string;
  tables: TextSourceTable[];
  attachment?: TextTemplateAttachment;
  rootTable?: string;
};

export function sourcesAt({ profile, tables, attachment, rootTable }: FieldSources, tags: TextTemplateTag[], scope: string) {
  function boundTable(at: string): string | undefined {
    const saved = at ? attachment?.lists.find(list => list.collection_path === at)?.table_name : attachment?.root_table ?? rootTable;
    if (saved) return saved;
    return tags.find(tag => tag.kind === "field" && tag.link && fieldScope(tag.path) === at)?.link?.table;
  }
  function candidates(at: string): TextSourceTable[] {
    const name = boundTable(at);
    const parent = parentScope(at);
    const available = parent === null
      ? tables.filter(table => table.issued !== "list" && startTable(tables, table.name, profile) === table)
      : boundTable(parent) ? children(candidates(parent)) : [];
    return name ? available.filter(table => table.name === name) : available;
  }
  function children(parents: TextSourceTable[]) {
    const lists = new Set(parents.flatMap(parent =>
      startTables(tables, profile, { root_table: parent.name, lists: [] }, "items[]")));
    return [...lists].filter(table => table.issued !== "main");
  }
  const start = candidates(scope);
  const lists = boundTable(scope) ? children(start) : [];
  return { start, lists };
}

// A link's own value is an ID. Show its readable fields, with the path that leads to them.
// At each level offer one more hop, so cyclic schemas remain finite.
export function fieldChoices(tables: TextSourceTable[], start: TextSourceTable[], prefix?: string) {
  const options: Array<{ name: string; path: string; target: string }> = [];
  const linked: typeof options = [];
  for (const path of prefix ? [prefix] : start.map(table => table.name + ".")) {
    const current = textColumnCompletion(tables, path, start);
    if (!current) continue;
    for (const column of current.columns) {
      options.push(column);
      if (column.target && !prefix && start.length === 1) {
        const next = textColumnCompletion(tables, column.path, start);
        if (next) linked.push(...next.columns.filter(child => !child.target));
      }
    }
  }
  return [...options, ...linked];
}

export function listName(tags: TextTemplateTag[], scope: string, table: string) {
  const existing = tags.find(tag => tag.kind === "open" && parentScope(tag.path) === scope
    && tags.some(field => field.link?.table === table && fieldScope(field.path) === tag.path));
  if (existing) return existing.relative;
  const taken = new Set(tags.flatMap(tag => {
    const parent = tag.kind === "field" ? fieldScope(tag.path) : parentScope(tag.path);
    return parent === scope ? [pathSegments(tag.relative)[0]] : [];
  }));
  let name = table;
  for (let suffix = 2; taken.has(name); suffix++) name = `${table}_${suffix}`;
  return name;
}

export function fieldInsertion(path: string, list?: string) {
  const field = `{{ ${path} }}`;
  // A single break joins lines in text templates. Two end each printed item.
  const before = list ? `{{ #${list} }}\n` : "";
  const after = list ? `\n\n{{ /${list} }}` : "";
  return { insert: before + field + after, cursor: before.length + field.length };
}
