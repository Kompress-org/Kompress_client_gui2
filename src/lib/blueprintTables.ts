import type { PortableValueSource } from "./blueprintDraft";
import { blueprintDocuments } from "./blueprintDraft";

export type BlueprintTable = {
  name: string;
  global: boolean;
  columns: Array<{ field_type: string }>;
  value_sources?: PortableValueSource[];
  accounting?: unknown;
  root_table?: string | null;
  links: Array<{ target_table: string; target_global: boolean }>;
  scripts: Array<{ script: string }>;
};

type Blueprint = {
  tables: BlueprintTable[];
  profile?: { documents_typst?: unknown; documents_text?: unknown };
  module_tables?: Array<{ table: string; scripts: Array<{ script: string }> }>;
};

function tableReference(name: string): RegExp {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9_-])${escapedName}($|[^a-z0-9_-])`, "i");
}

function breaksRelatedScriptPath(blueprint: Blueprint, source: BlueprintTable, removed: BlueprintTable): boolean {
  if (source.global !== removed.global) return false;
  const graph = new Map<string, Set<string>>();
  for (const table of blueprint.tables.filter((table) => table.global === source.global)) {
    const name = table.name.toLowerCase();
    if (!graph.has(name)) graph.set(name, new Set());
    for (const link of table.links.filter((link) => link.target_global === source.global)) {
      const target = link.target_table.toLowerCase();
      if (!graph.has(target)) graph.set(target, new Set());
      graph.get(name)!.add(target);
      graph.get(target)!.add(name);
    }
  }
  const distance = (start: string, end: string, excluded?: string): number => {
    const queue: Array<[string, number]> = [[start, 0]];
    const seen = new Set([start]);
    for (let index = 0; index < queue.length; index++) {
      const [node, depth] = queue[index];
      if (node === excluded) continue;
      if (node === end) return depth;
      for (const next of graph.get(node) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push([next, depth + 1]);
        }
      }
    }
    return Infinity;
  };
  for (const { script } of source.scripts) {
    if (!/\bsteel_related_(aggregate|count_rows|exists)\b/.test(script)) continue;
    const endpoints = [...new Set([source.name.toLowerCase(), ...[...graph.keys()]
      .filter((name) => tableReference(name).test(script))])];
    for (let left = 0; left < endpoints.length; left++) {
      for (let right = left + 1; right < endpoints.length; right++) {
        if (distance(endpoints[left], endpoints[right])
          !== distance(endpoints[left], endpoints[right], removed.name.toLowerCase())) return true;
      }
    }
  }
  return false;
}

export function blueprintTableRemovalBlockers(blueprint: Blueprint, target: BlueprintTable): string[] {
  const sameName = (name: string | null | undefined) => name?.toLowerCase() === target.name.toLowerCase();
  const scriptReference = tableReference(target.name);
  const blockers = new Set<string>();
  const isAccountCatalog = !target.global && target.columns.some((column) => column.field_type.toLowerCase() === "account");
  for (const table of blueprint.tables) {
    if (table === target) continue;
    if (isAccountCatalog && !table.global && (table.accounting != null
      || table.links.some((link) => !link.target_global && link.target_table.toLowerCase() === "ledger_accounts")
      || table.scripts.some(({ script }) => /(^|[^a-z0-9_-])ledger_accounts($|[^a-z0-9_-])/i.test(script)))) {
      blockers.add(table.name);
    }
    if ((table.global === target.global && sameName(table.root_table))
      || table.links.some((link) => link.target_global === target.global && sameName(link.target_table))
      || table.value_sources?.some(({ source }) => source !== "Manual" && source.Table.global === target.global && sameName(source.Table.table))) {
      blockers.add(table.name);
    }
    // Script dependencies are not listed in the portable format. Keep tables
    // mentioned in scripts until those scripts' owning tables are removed.
    if (table.scripts.some(({ script }) => scriptReference.test(script))
      || (table.scripts.some(({ script }) => /\bsteel_related_/.test(script))
        && breaksRelatedScriptPath(blueprint, table, target))) {
      blockers.add(table.name);
    }
  }
  for (const table of blueprint.module_tables ?? []) {
    if (table.scripts.some(({ script }) => scriptReference.test(script))) blockers.add(table.table);
  }
  const documents = blueprintDocuments(blueprint);
  if (!target.global) {
    for (const template of documents.enabled_templates) {
      if (sameName(template.root_table)) blockers.add(template.template_name);
    }
    for (const binding of documents.invoice_bindings) {
      if (sameName(binding.table) || sameName(binding.source_table)) blockers.add(binding.template_name);
    }
  }
  return [...blockers];
}

export function blueprintTables(json: string): Array<{ table: BlueprintTable; blockers: string[] }> {
  if (!json) return [];
  try {
    const blueprint: Blueprint = JSON.parse(json);
    if (!blueprint || !Array.isArray(blueprint.tables)
    || blueprint.tables.some((table) => typeof table.name !== "string"
      || !Array.isArray(table.columns) || !Array.isArray(table.links) || !Array.isArray(table.scripts))) return [];
    return blueprint.tables.map((table) => ({ table, blockers: blueprintTableRemovalBlockers(blueprint, table) }));
  } catch {
    return [];
  }
}
