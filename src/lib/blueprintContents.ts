import { blueprintDocuments } from "./blueprintDraft.ts";

export function blueprintValidationRules(config: any): Record<string, unknown> {
  if (!config || typeof config !== "object" || Array.isArray(config)) return {};
  const rules: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (key === "data_key" || key === "locked" || value == null || value === "") continue;
    if ((key === "required" || key === "external_validation_enabled") && value === false) continue;
    if (Array.isArray(value) && !value.length) continue;
    if (key === "limits") {
      const limits = value as Record<string, unknown>;
      const active = Object.fromEntries(Object.entries(limits).filter(([name, item]) => item != null
        && (name === "min" || name === "max" ? item !== 0 : name !== "count_mode")));
      if (Object.keys(active).length) rules.limits = { ...active, ...(limits.count_mode != null ? { count_mode: limits.count_mode } : {}) };
    } else if (key === "allowed_values") {
      const allowed = value as { values?: unknown[] };
      if (allowed.values?.length) rules.allowed_values = value;
    } else {
      rules[key] = value;
    }
  }
  return rules;
}

export function blueprintColumnLabel(table: any, physicalName: string): string {
  return table?.columns?.find((column: any) => column.physical_name === physicalName)?.display_name ?? physicalName;
}

export function blueprintContents(blueprint: any, selectedTables?: any[], selectedBindings?: any[]) {
  const documents = blueprintDocuments(blueprint);
  const allTables: any[] = blueprint.tables ?? [];
  const tables = selectedTables ?? allTables;
  const tableLabel = (table: any) => `${table.global ? "global." : ""}${table.name}`;
  const findTable = (name: string, global: boolean) => allTables.find((table) => table.global === global && table.name.toLowerCase() === name.toLowerCase());
  return {
    scripts: tables.flatMap((table) => ((table.scripts ?? []) as any[]).map((script: any) => ({
      table: tableLabel(table), column: blueprintColumnLabel(table, script.target_column), definition: script,
    }))),
    validations: tables.flatMap((table) => ((table.validations ?? []) as any[]).map((validation: any) => ({
      table: tableLabel(table), column: blueprintColumnLabel(table, validation.data_key), definition: validation,
    }))),
    links: tables.flatMap((table) => (table.links as any[]).map((link: any) => ({
      from: `${tableLabel(table)}.${blueprintColumnLabel(table, link.physical_column)}`,
      to: `${link.target_global ? "global." : ""}${link.target_table}`,
    }))),
    projections: tables.flatMap((table) => (table.projections as any[]).map((projection: any) => {
      const link = table.links.find((candidate: any) => candidate.physical_column === projection.link_physical_column);
      const source = link ? findTable(link.target_table, link.target_global) : undefined;
      return {
        from: `${tableLabel(table)}.${blueprintColumnLabel(table, projection.output_physical_column)}`,
        through: `${tableLabel(table)}.${blueprintColumnLabel(table, projection.link_physical_column)}`,
        to: source ? `${tableLabel(source)}.${blueprintColumnLabel(source, projection.source_physical_column)}` : projection.source_physical_column,
      };
    })),
    valueSources: tables.flatMap((table) => (table.value_sources ?? []).map((source: any) => {
      const target = source.source === "Manual" ? null : findTable(source.source.Table.table, source.source.Table.global);
      const selector = table.columns.find((column: any) => column.physical_name === source.selector);
      return { from: `${tableLabel(table)}.${blueprintColumnLabel(table, source.output)}`,
        selector: blueprintColumnLabel(table, source.selector),
        option: selector?.option_aliases?.find((alias: any) => alias.canonical_value === source.option)?.display_alias ?? source.option,
        to: target ? `${tableLabel(target)}.${blueprintColumnLabel(target, source.source.Table.column)}` : null };
    })),
    families: tables.filter((table) => table.root_table).map((table) => ({
      from: tableLabel(table), to: `${table.global ? "global." : ""}${table.root_table}`,
    })),
    bindings: (selectedBindings ?? documents.invoice_bindings ?? []).map((binding: any) => ({
      ...binding,
      column: blueprintColumnLabel(findTable(binding.table, false), binding.column),
      source_column: binding.source_table && binding.source_column
        ? blueprintColumnLabel(findTable(binding.source_table, binding.source_global === true), binding.source_column) : binding.source_column,
    })),
  };
}

export type BlueprintContentKind = "definition" | "scripts" | "validations" | "relationships" | "templates";
export type BlueprintContentRow = {
  key: string;
  kind: "table" | "profile" | "templates" | "report";
  report?: any;
  tableIndex?: number;
  table?: any;
  templates: any[];
  enabled: any[];
  bindings: any[];
  counts: Record<BlueprintContentKind, number>;
};

export function blueprintContentRows(blueprint: any): BlueprintContentRow[] {
  const documents = blueprintDocuments(blueprint);
  const assignedTemplates = new Set<any>();
  const assignedEnabled = new Set<any>();
  const assignedBindings = new Set<any>();
  const rows: BlueprintContentRow[] = (blueprint.tables ?? []).map((table: any, tableIndex: number): BlueprintContentRow => {
    const belongs = (name: string) => !table.global && name.toLowerCase() === table.name.toLowerCase();
    const enabled = (documents.enabled_templates ?? []).filter((item: any) => belongs(item.root_table));
    const bindings = (documents.invoice_bindings ?? []).filter((item: any) => belongs(item.table));
    const templates = (documents.templates ?? []).filter((template: any) => [...enabled, ...bindings].some((item) =>
      item.template_name === template.name && item.template_source_sha256 === template.source_sha256));
    templates.forEach((item: any) => assignedTemplates.add(item));
    enabled.forEach((item: any) => assignedEnabled.add(item));
    bindings.forEach((item: any) => assignedBindings.add(item));
    return { key: `table-${tableIndex}`, kind: "table", tableIndex, table, templates, enabled, bindings, counts: {
      definition: table.columns.length,
      scripts: table.scripts?.length ?? 0,
      validations: table.validations?.length ?? 0,
      relationships: table.links.length + table.projections.length + (table.value_sources?.length ?? 0) + (table.root_table ? 1 : 0),
      templates: templates.length + enabled.length + bindings.length,
    } };
  });
  if (Object.values(blueprint.profile ?? {}).some((value) => value != null && value !== "" && (!Array.isArray(value) || value.length > 0))) {
    rows.push({ key: "profile", kind: "profile", templates: [], enabled: [], bindings: [],
      counts: { definition: 1, scripts: 0, validations: 0, relationships: 0, templates: 0 } });
  }
  const templates = (documents.templates ?? []).filter((item: any) => !assignedTemplates.has(item));
  const enabled = (documents.enabled_templates ?? []).filter((item: any) => !assignedEnabled.has(item));
  const bindings = (documents.invoice_bindings ?? []).filter((item: any) => !assignedBindings.has(item));
  const count = templates.length + enabled.length + bindings.length;
  if (count) rows.push({ key: "templates", kind: "templates", templates, enabled, bindings,
    counts: { definition: 0, scripts: 0, validations: 0, relationships: 0, templates: count } });
  for (const report of blueprint.reports ?? []) {
    rows.push({ key: `report-${report.id}`, kind: "report", report, templates: [], enabled: [], bindings: [],
      counts: { definition: 1, scripts: 0, validations: 0, relationships: 0, templates: 0 } });
  }
  return rows;
}
