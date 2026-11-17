import type { LinkMode } from "./linkMode.ts";

export type TableCreationDraft = {
  tableName: string;
  global: boolean;
  columns: Array<{
    name: string;
    field_type: string;
    link_mode?: LinkMode;
    linked_value: { link_column: string; source_column: string; mode: LinkMode } | null;
    indexed: boolean;
    quantity_ledger: boolean;
    required: boolean;
    unique: boolean;
    rounded: boolean;
    currency: string;
    compound: boolean;
  }>;
  generatedAliases: Record<string, string>;
  generatedIndexes: string[];
  rowDisplayColumns: string[];
};

export type BlueprintCreatedTable = { name: string; profile: string; global: boolean };

export type BlueprintSource = {
  blueprint: any;
  filePath?: string;
  target: string;
  returnTo: string;
  created?: Record<number, BlueprintCreatedTable>;
};

export function blueprintDocuments(blueprint: any) {
  const contracts = [blueprint.profile?.documents_typst, blueprint.profile?.documents_text].filter((value) => value != null);
  return {
    templates: contracts.flatMap((contract) => contract.templates ?? []),
    enabled_templates: contracts.flatMap((contract) => contract.enabled_templates ?? []),
    invoice_bindings: contracts.flatMap((contract) => contract.invoice_bindings ?? []),
  };
}

export function blueprintTableDependencies(table: any, available: BlueprintCreatedTable[] = []): string[] {
  return [...new Set<string>(table.links
    .filter((link: any) => !(link.target_table.toLowerCase() === table.name.toLowerCase() && link.target_global === table.global)
      && !(table.accounting && link.physical_column === table.accounting.account)
      && !available.some((existing) => existing.global === link.target_global && existing.name.toLowerCase() === link.target_table.toLowerCase()))
    .map((link: any) => `${link.target_global ? "global." : ""}${link.target_table}`))];
}

export function blueprintTableStatus(source: BlueprintSource, tableIndex: number, target: string, catalog?: BlueprintCreatedTable[]) {
  const inTarget = (table: BlueprintCreatedTable) => table.global || table.profile === target;
  const available = (catalog ?? Object.values(source.created ?? {})).filter(inTarget);
  const imported = source.blueprint.tables[tableIndex];
  const recorded = source.created?.[tableIndex];
  const created = recorded && inTarget(recorded)
    ? available.find((table) => table.global === recorded.global && table.name.toLowerCase() === recorded.name.toLowerCase())
    : undefined;
  const existing = created ?? available.find((table) => table.global === imported.global && table.name.toLowerCase() === imported.name.toLowerCase());
  return { existing, dependencies: blueprintTableDependencies(imported, available) };
}
