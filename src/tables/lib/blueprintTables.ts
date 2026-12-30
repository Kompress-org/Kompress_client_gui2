import { blueprintDocuments, blueprintTableLinks } from "./blueprintDraft";

export type BlueprintTable = {
  name: string;
  global?: boolean;
  columns: Array<{ name: string; field_type?: string; linked_value?: { link_column: string; source_column: string } }>;
  root_table?: string | null;
  scripts?: Array<{ column: string; script: string }>;
};

type Blueprint = {
  tables: BlueprintTable[];
  profile?: { documents?: unknown };
  module_tables?: Array<{ table: string; scripts?: Array<{ column: string; script: string }> }>;
};

function tableReference(name: string): RegExp {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9_-])${escapedName}($|[^a-z0-9_-])`, "i");
}

function breaksRelatedScriptPath(blueprint: Blueprint, source: BlueprintTable, removed: BlueprintTable): boolean {
  if (!!source.global !== !!removed.global) return false;
  const graph = new Map<string, Set<string>>();
  for (const table of blueprint.tables.filter((table) => !!table.global === !!source.global)) {
    const name = table.name.toLowerCase();
    if (!graph.has(name)) graph.set(name, new Set());
    for (const link of blueprintTableLinks(table, blueprint.tables).filter((link) => link.target_global === !!source.global)) {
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
  for (const { script } of source.scripts ?? []) {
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
  const isAccountCatalog = !target.global && target.columns.some((column) => (column.field_type ?? "").toLowerCase() === "account");
  for (const table of blueprint.tables) {
    if (table === target) continue;
    if (isAccountCatalog && !table.global && (table.columns.some((column) => column.field_type?.toLowerCase() === "accounting")
      || blueprintTableLinks(table, blueprint.tables).some((link) => !link.target_global && link.target_table.toLowerCase() === "ledger_accounts")
      || (table.scripts ?? []).some(({ script }) => /(^|[^a-z0-9_-])ledger_accounts($|[^a-z0-9_-])/i.test(script)))) {
      blockers.add(table.name);
    }
    if ((!!table.global === !!target.global && sameName(table.root_table))
      || blueprintTableLinks(table, blueprint.tables).some((link) => link.target_global === !!target.global && sameName(link.target_table))) {
      blockers.add(table.name);
    }
    // Script dependencies are not listed in the portable format. Keep tables
    // mentioned in scripts until those scripts' owning tables are removed.
    if ((table.scripts ?? []).some(({ script }) => scriptReference.test(script))
      || ((table.scripts ?? []).some(({ script }) => /\bsteel_related_/.test(script))
        && breaksRelatedScriptPath(blueprint, table, target))) {
      blockers.add(table.name);
    }
  }
  for (const table of blueprint.module_tables ?? []) {
    if ((table.scripts ?? []).some(({ script }) => scriptReference.test(script))) blockers.add(table.table);
  }
  const documents = blueprintDocuments(blueprint);
  const references = (name?: string, global?: boolean) => !!global === !!target.global && sameName(name);
  for (const template of documents.enabled_templates) {
    if (references(template.root_table, template.root_global)
      || references(template.issue_closure?.posting_table)
      || template.existing_tables?.lists?.some((list: any) => references(list.table_name, template.root_global))) {
      blockers.add(template.template_name);
    }
  }
  for (const binding of documents.invoice_bindings) {
    if (references(binding.table, binding.table_global) || references(binding.source_table, binding.source_global)
      || binding.later_columns?.some((step: any) => references(step.table, step.global))) {
      blockers.add(binding.template_name);
    }
  }
  return [...blockers];
}

export function blueprintTables(blueprint: Blueprint): Array<{ table: BlueprintTable; blockers: string[] }> {
  return blueprint.tables.map((table) => ({ table, blockers: blueprintTableRemovalBlockers(blueprint, table) }));
}
