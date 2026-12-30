import { blueprintDocuments, blueprintTableLinks } from "./blueprintDraft.ts";

export function blueprintValidationRules(config: any): Record<string, unknown> {
  return config && typeof config === "object" && !Array.isArray(config) ? { ...config } : {};
}

export function blueprintContents(blueprint: any, selectedTables?: any[], selectedBindings?: any[]) {
  const documents = blueprintDocuments(blueprint);
  const allTables: any[] = blueprint.tables ?? [];
  const tables = selectedTables ?? allTables;
  const tableLabel = (table: any) => table.module ? `${table.module} · ${table.table}` : `${table.global ? "global." : ""}${table.name}`;
  return {
    scripts: tables.flatMap((table) => ((table.scripts ?? []) as any[]).map((script: any) => ({
      table: tableLabel(table), column: script.column, definition: script,
    }))),
    validations: tables.flatMap((table) => ((table.validations ?? []) as any[]).map((validation: any) => ({
      table: tableLabel(table), column: validation.column, definition: validation,
    }))),
    links: tables.flatMap((table) => blueprintTableLinks({ ...table, columns: Array.isArray(table.columns) ? table.columns : [] }, allTables).map((link) => ({
      from: `${tableLabel(table)}.${link.column}`,
      to: `${link.target_global ? "global." : ""}${link.target_table}`,
    }))),
    linkedValues: tables.flatMap((table) => (Array.isArray(table.columns) ? table.columns : []).filter((column: any) => column.linked_value).map((column: any) => {
      const projection = column.linked_value;
      const link = blueprintTableLinks(table, allTables).find((candidate) => candidate.column === projection.link_column);
      return {
        from: `${tableLabel(table)}.${column.name}`,
        through: `${tableLabel(table)}.${projection.link_column}`,
        to: link ? `${link.target_global ? "global." : ""}${link.target_table}.${projection.source_column}` : projection.source_column,
      };
    })),
    families: tables.filter((table) => table.root_table).map((table) => ({
      from: tableLabel(table), to: `${table.global ? "global." : ""}${table.root_table}`,
    })),
    bindings: selectedBindings ?? documents.invoice_bindings ?? [],
  };
}

export type BlueprintContentKind = "definition" | "scripts" | "validations" | "relationships" | "templates";
export type BlueprintContentRow = {
  key: string;
  kind: "table" | "module_table" | "profile" | "templates" | "report";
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
    const belongs = (name: string, global?: boolean) => !!global === !!table.global && name.toLowerCase() === table.name.toLowerCase();
    const enabled = (documents.enabled_templates ?? []).filter((item: any) => belongs(item.root_table, item.root_global));
    const bindings = (documents.invoice_bindings ?? []).filter((item: any) => belongs(item.table, item.table_global));
    const templates = (documents.templates ?? []).filter((template: any) => [...enabled, ...bindings].some((item) =>
      item.template_name === template.name && item.template_source_sha256 === template.source_sha256));
    templates.forEach((item: any) => assignedTemplates.add(item));
    enabled.forEach((item: any) => assignedEnabled.add(item));
    bindings.forEach((item: any) => assignedBindings.add(item));
    return { key: `table-${tableIndex}`, kind: "table", tableIndex, table, templates, enabled, bindings, counts: {
      definition: table.columns.length,
      scripts: table.scripts?.length ?? 0,
      validations: table.validations?.length ?? 0,
      relationships: blueprintTableLinks(table).length + table.columns.filter((column: any) => column.linked_value).length + (table.root_table ? 1 : 0),
      templates: templates.length + enabled.length + bindings.length,
    } };
  });
  for (const [index, customization] of (blueprint.module_tables ?? []).entries()) {
    rows.push({ key: `module-table-${index}`, kind: "module_table", table: customization, templates: [], enabled: [], bindings: [],
      counts: { definition: Object.keys(customization.columns ?? {}).length + (customization.row_display_columns != null ? 1 : 0),
        scripts: customization.scripts?.length ?? 0, validations: customization.validations?.length ?? 0, relationships: 0, templates: 0 } });
  }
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
