import { translate as uiMessage } from "../../i18n";
import { canonicalTableName, hasValidTableNameSyntax } from "../../tables/lib/tableNames.ts";
import { hasValidColumnDisplayNameBoundary } from "../../tables/lib/columnDisplayNames.ts";
import { LinkMode } from "../../tables/lib/linkMode.ts";
import { pathSegments } from "./invoiceHydration.ts";

import type { ModuleColumnRole, ModuleDescriptor } from "../../modules/shared/modules.ts";

export type TemplateColumnTypeMetadata = Record<string, { compound?: boolean; requires_currency?: boolean }>;
export type TemplateModuleMapping = { modules: readonly ModuleDescriptor[]; columnTypes: TemplateColumnTypeMetadata };

export type TemplateColumnDraft = {
  id: string;
  name: string;
  fieldType: string;
  currency: string;
  required: boolean;
  indexed: boolean;
  quantityLedger: boolean;
  booleanLedger: number;
  rounded: boolean;
  parentLink: boolean;
};

export type TemplateTableDraft = {
  scope: string;
  parentScope: string | null;
  tableName: string;
  columns: TemplateColumnDraft[];
  rowDisplayColumns: string;
  generatedAliases: string;
};

export type TemplateBindingDraft = {
  fieldPath: string;
  scope: string;
  columnId: string | null;
  moduleRole: ModuleColumnRole | null;
  sourceTableName: string;
  sourceColumnName: string;
};

export type InvoiceTemplateMappingDraft = {
  fieldPaths: string[];
  tables: TemplateTableDraft[];
  bindings: TemplateBindingDraft[];
  linkModes?: Record<string, LinkMode>;
};

export type ApplyInvoiceTemplateMapping = {
  tables: any[];
  fieldBindings: any[];
};

function identifier(value: string, fallback: string): string {
  const normalized = value.toLocaleLowerCase()
    .replace(/\[\]/g, "")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const prefixed = /^[a-z]/.test(normalized) ? normalized : `field_${normalized}`;
  return (prefixed || fallback).slice(0, 63);
}

export function collectionScopes(fieldPath: string): string[] {
  const scopes: string[] = [];
  const prefix: string[] = [];
  for (const segment of pathSegments(fieldPath)) {
    prefix.push(segment);
    if (segment.endsWith("[]")) scopes.push(prefix.join("."));
  }
  return scopes;
}

export function fieldScope(fieldPath: string): string {
  return collectionScopes(fieldPath).at(-1) ?? "";
}

function uniqueName(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    const ending = `_${suffix++}`;
    candidate = `${base.slice(0, 63 - ending.length)}${ending}`;
  }
  used.add(candidate);
  return candidate;
}

function parentScope(scope: string): string | null {
  if (!scope) return null;
  return collectionScopes(scope.slice(0, -2)).at(-1) ?? "";
}

function defaultTableName(inputTableName: string, scope: string): string {
  if (!scope) return inputTableName;
  const scopeName = scope.split(".").map((part) => part.replace(/\[\]$/, "")).join("_");
  return identifier(`${inputTableName}_${scopeName}`, "invoice_items");
}

export function createInvoiceTemplateMapping(fieldPaths: string[], inputTableName: string): InvoiceTemplateMappingDraft {
  const scopes = ["", ...new Set(fieldPaths.flatMap(collectionScopes))];
  const tables: TemplateTableDraft[] = [];
  const bindings: TemplateBindingDraft[] = [];

  for (const scope of scopes) {
    const tableName = defaultTableName(inputTableName, scope);
    const parent = parentScope(scope);
    const columns: TemplateColumnDraft[] = [];
    const usedNames = new Set<string>();
    if (scope) {
      const parentName = defaultTableName(inputTableName, parent ?? "");
      const name = uniqueName(identifier(`${parentName}_id`, "parent_id"), usedNames);
      columns.push({ id: `${scope}:parent`, name, fieldType: `link(${parentName})`, currency: "", required: true, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: true });
    }
    for (const [index, fieldPath] of fieldPaths.entries()) {
      if (fieldScope(fieldPath) !== scope) continue;
      const leaf = pathSegments(fieldPath).at(-1) ?? "field";
      const name = uniqueName(identifier(leaf, "field"), usedNames);
      const id = `${scope}:field:${index}`;
      columns.push({ id, name, fieldType: "text", currency: "", required: false, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false });
      bindings.push({ fieldPath, scope, columnId: id, moduleRole: null, sourceTableName: "", sourceColumnName: "" });
    }
    tables.push({ scope, parentScope: parent, tableName, columns, rowDisplayColumns: "", generatedAliases: "" });
  }
  return { fieldPaths, tables, bindings };
}

export function createSourceMappedInvoiceDraft(
  fieldPaths: string[],
  inputTableName: string,
  sources: Array<{ name: string; columns: Array<{ name: string; fieldType: string }> }>,
): InvoiceTemplateMappingDraft {
  const draft = createInvoiceTemplateMapping(fieldPaths, inputTableName);
  for (const table of draft.tables) table.columns = table.columns.filter((column) => column.parentLink);
  for (const binding of draft.bindings) {
    binding.columnId = null;
    const relativePath = binding.scope ? binding.fieldPath.slice(binding.scope.length + 1) : binding.fieldPath;
    const parts = pathSegments(relativePath);
    if (parts.length < 2) continue;
    const [tableName, columnName] = parts;
    const matches = sources.flatMap((source) => {
      if (source.name !== tableName) return [];
      return source.columns.filter((column) => column.name === columnName).map((column) => ({ source, column }));
    });
    if (matches.length !== 1) continue;
    const { source, column } = matches[0];
    const table = draft.tables.find((candidate) => candidate.scope === binding.scope)!;
    if (canonicalTableName(source.name) === canonicalTableName(table.tableName)) continue;
    const linkId = `${binding.scope}:source:${source.name}:${source.name}`;
    if (!table.columns.some((candidate) => candidate.id === linkId)) {
      // The link column is named after the table it links to.
      const name = uniqueName(source.name, new Set(table.columns.map((candidate) => candidate.name)));
      table.columns.push({ id: linkId, name, fieldType: `link(${source.name})`, currency: "", required: true, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false });
    }
    binding.columnId = linkId;
    binding.sourceTableName = source.name;
    binding.sourceColumnName = column.name;
  }
  for (const binding of draft.bindings) {
    if (binding.columnId) continue;
    const table = draft.tables.find((candidate) => candidate.scope === binding.scope)!;
    const relativePath = pathSegments(binding.scope ? binding.fieldPath.slice(binding.scope.length + 1) : binding.fieldPath).join(".");
    const used = new Set(table.columns.map((column) => column.name));
    let name = relativePath;
    let suffix = 2;
    while (used.has(name)) name = `${relativePath}_${suffix++}`;
    const id = `${binding.scope}:local:${binding.fieldPath}`;
    table.columns.push({ id, name, fieldType: "text", currency: "", required: false, indexed: false, quantityLedger: false, booleanLedger: 0, rounded: false, parentLink: false });
    binding.columnId = id;
  }
  return draft;
}

function parseAliases(value: string): any[] {
  return value.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const separator = line.indexOf("=");
    if (separator < 1 || !line.slice(separator + 1).trim()) throw new Error(uiMessage("ui-final-43ff8da10d85"));
    return { generated_name: line.slice(0, separator).trim(), alias: line.slice(separator + 1).trim() };
  });
}

// Every field bound through one source column follows that column's mode.
export function sourceLinkModes(draft: InvoiceTemplateMappingDraft) {
  const links = new Map<string, LinkMode>();
  for (const { columnId, sourceTableName } of draft.bindings) {
    if (columnId && sourceTableName) links.set(columnId, draft.linkModes?.[columnId] ?? LinkMode.Copied);
  }
  return links;
}

export function buildInvoiceTemplateMapping(draft: InvoiceTemplateMappingDraft, profileName: string, inputTableName: string, metadata: TemplateModuleMapping = { modules: [], columnTypes: { money: { requires_currency: true } } }): ApplyInvoiceTemplateMapping {
  const tableByScope = new Map(draft.tables.map((table) => [table.scope, table]));
  if (draft.tables.length === 0 || tableByScope.size !== draft.tables.length || !tableByScope.has("")) throw new Error("Every template scope needs exactly one table");
  const tableNames = new Set<string>();
  for (const table of draft.tables) {
    if (!hasValidTableNameSyntax(table.tableName)) throw new Error(uiMessage("ui-final-b81f0a2db342"));
    if (table.scope === "" && canonicalTableName(table.tableName) !== canonicalTableName(inputTableName)) throw new Error(`The root table must be named '${inputTableName}'`);
    const canonicalName = canonicalTableName(table.tableName);
    if (tableNames.has(canonicalName)) throw new Error(uiMessage("ui-final-d7b3eb2ec502"));
    tableNames.add(canonicalName);
    const names = new Set<string>();
    for (const column of table.columns) {
      if (!hasValidColumnDisplayNameBoundary(column.name)) throw new Error(uiMessage("ui-final-2e2ce0fc4e70"));
      if (names.has(column.name)) throw new Error(uiMessage("ui-final-9c4b272adefe"));
      names.add(column.name);
      const type = column.fieldType.toLocaleLowerCase();
      if (metadata.columnTypes[type]?.compound && column.name !== type) throw new Error(uiMessage("ui-final-d2c96d036e18"));
      if ((metadata.columnTypes[type]?.requires_currency ?? type === "money") && !/^[A-Z]{3}$/.test(column.currency)) throw new Error(uiMessage("ui-final-6a09daf2c7ff"));
      if (!(metadata.columnTypes[type]?.requires_currency ?? type === "money") && column.currency) throw new Error(uiMessage("ui-final-fd9210e6a6b1"));
    }
    if (table.scope) {
      const parent = tableByScope.get(table.parentScope ?? "");
      if (!parent) throw new Error(uiMessage("ui-final-ead4d3eb7e2f"));
      const parentLinks = table.columns.filter((column) => column.parentLink);
      if (parentLinks.length !== 1) throw new Error(uiMessage("ui-final-ab8358fda93a"));
    }
  }

  const bindings = new Map(draft.bindings.map((binding) => [binding.fieldPath, binding]));
  if (bindings.size !== draft.fieldPaths.length) throw new Error("Every declared Typst field must have exactly one mapping");
  const usedRoles = new Set<string>();
  const fieldBindings = draft.fieldPaths.map((fieldPath) => {
    const binding = bindings.get(fieldPath);
    if (!binding || binding.scope !== fieldScope(fieldPath)) throw new Error(uiMessage("ui-final-939da952a3e2"));
    const table = tableByScope.get(binding.scope);
    if (!table) throw new Error(uiMessage("ui-final-dea49a4611c3"));
    if (binding.moduleRole) {
      const role = metadata.modules.find((module) => module.id === binding.moduleRole!.module_id)?.column_roles
        .find((role) => role.name === binding.moduleRole!.name);
      if (!role || !table.columns.some((column) => column.fieldType.toLocaleLowerCase() === role.field_type)) throw new Error("The module role is unavailable for this table");
      if (binding.columnId || binding.sourceTableName || binding.sourceColumnName) throw new Error("A module role cannot also map a source column");
      const roleKey = `${binding.scope}:${binding.moduleRole.module_id}:${binding.moduleRole.name}`;
      if (usedRoles.has(roleKey)) throw new Error(uiMessage("ui-final-8712154a00e8"));
      usedRoles.add(roleKey);
      return { field_path: fieldPath, collection_path: binding.scope, column_name: "", module_role: binding.moduleRole, source_table_name: "", source_column_name: "" };
    }
    const column = table.columns.find((candidate) => candidate.id === binding.columnId && !candidate.parentLink && !metadata.columnTypes[candidate.fieldType.toLocaleLowerCase()]?.compound);
    if (!column) throw new Error(uiMessage("ui-final-54c1cab658b8"));
    if (binding.sourceTableName && !binding.sourceColumnName) throw new Error(uiMessage("ui-final-6e166afce1f3"));
    if (!binding.sourceTableName && binding.sourceColumnName) throw new Error(uiMessage("ui-final-3b6f464c20f1"));
    if (binding.sourceTableName && !column.fieldType.toLocaleLowerCase().startsWith(`link(${binding.sourceTableName.toLocaleLowerCase()})`)) throw new Error(uiMessage("ui-final-a4ee6797832a"));
    return { field_path: fieldPath, collection_path: binding.scope, column_name: column.name, module_role: null, source_table_name: binding.sourceTableName, source_column_name: binding.sourceColumnName };
  });

  const modes = sourceLinkModes(draft);
  const tables = draft.tables.map((table) => {
    const parent = table.scope ? tableByScope.get(table.parentScope ?? "") : null;
    return {
      collection_path: table.scope,
      definition: {
        table_name: table.tableName,
        columns: table.columns.map((column) => ({
          name: column.name,
          field_type: column.parentLink && parent ? `link(${parent.tableName})` : column.fieldType,
          rounding: column.rounded ? 1 : 0,
          quantity_ledger: column.quantityLedger,
          currency: column.currency,
          required: column.parentLink || column.required,
          link_mode: column.parentLink ? LinkMode.Lookup : modes.get(column.id) ?? LinkMode.Lookup,
          boolean_ledger: column.booleanLedger,
        })),
        indexes: table.columns.filter((column) => column.indexed && !column.parentLink).map((column) => column.name),
        profile_name: profileName,
        row_display_columns: table.rowDisplayColumns.split(",").map((value) => value.trim()).filter(Boolean),
        accounting_currency: "",
        global: false,
        generated_aliases: parseAliases(table.generatedAliases),
        rate_source_id: "",
        foreign_currencies: [],
      },
    };
  });
  return { tables, fieldBindings };
}
