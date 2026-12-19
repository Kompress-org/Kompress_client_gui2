import type { AccountingDefinition, ConversionDefinition, LedgerPostingDefinition, RowCurrencyDefinition } from "../api";
import type { BlueprintImportTableStatus } from "./blueprintImportPlan.ts";
import type { LinkMode } from "./linkMode.ts";

export type TableCreationDraft = {
  tableName: string;
  global: boolean;
  columns: Array<{
    name: string;
    field_type: string;
    link_mode?: LinkMode;
    linked_value: { link_column: string; source_column: string; mode: LinkMode; overridable: boolean } | null;
    indexed: boolean;
    quantity_ledger: boolean;
    allow_negative_balance: boolean;
    required: boolean;
    unique: boolean;
    rounded: boolean;
    currency: string;
    compound: boolean;
    boolean_ledger: 0 | 1 | 2;
    row_currency: RowCurrencyDefinition | null;
    conversion: ConversionDefinition | null;
    ledger_postings: LedgerPostingDefinition[];
    accounting?: AccountingDefinition | null;
  }>;
  generatedAliases: Record<string, string>;
  generatedIndexes: string[];
  rowDisplayColumns: string[];
  ownerLinkColumn: string | null;
};

export type BlueprintCreatedTable = { name: string; profile: string; global: boolean };

export type BlueprintReview = {
  blueprint: any;
  copySuggestions: Array<{
    tableIndex: number;
    column: string;
    linkColumn: string;
    sourceTableIndex: number;
    sourceColumn: string;
    enforcement: "strict" | "overridable";
  }>;
};

export function blueprintCopySuggestions(review: BlueprintReview, statuses?: (BlueprintImportTableStatus | undefined)[]) {
  const name = (index: number) => {
    const table = review.blueprint.tables[index];
    return `${table.global ? "global." : ""}${table.name}`;
  };
  return review.copySuggestions
    .filter(({ tableIndex, sourceTableIndex }) => !statuses
      || (statuses[tableIndex] === "new" && (statuses[sourceTableIndex] === "new" || statuses[sourceTableIndex] === "matches")))
    .map(({ tableIndex, column, linkColumn, sourceTableIndex, sourceColumn, enforcement }) => ({
      target: `${name(tableIndex)}.${column}`,
      link: linkColumn,
      source: `${name(sourceTableIndex)}.${sourceColumn}`,
      enforcement,
    }));
}

export type BlueprintSource = BlueprintReview & {
  filePath: string;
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

export function blueprintTableLinks(table: any, tables: Array<{ name: string; global?: boolean }> = []): Array<{ column: string; target_table: string; target_global: boolean }> {
  return table.columns.flatMap((column: any) => {
    const target = /^link\((.+)\)$/i.exec(column.field_type ?? "")?.[1];
    if (!target) return [];
    const name = target.replace(/^global\./i, "");
    const candidates = tables.filter((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    const global = /^global\./i.test(target) || !!table.global
      || (!candidates.some((candidate) => !candidate.global) && candidates.some((candidate) => candidate.global));
    return [{ column: column.name, target_table: name, target_global: global }];
  });
}

export function blueprintTableDependencies(table: any, available: BlueprintCreatedTable[] = [], declarations: Array<{ name: string; global?: boolean }> = []): string[] {
  const links = blueprintTableLinks(table, [...declarations, ...available]);
  if (table.root_table) links.push({ column: "", target_table: table.root_table, target_global: !!table.global });
  return [...new Set(links.filter((link) => !(link.target_table.toLowerCase() === table.name.toLowerCase() && link.target_global === !!table.global)
    && !available.some((existing) => existing.global === link.target_global && existing.name.toLowerCase() === link.target_table.toLowerCase()))
    .map((link) => `${link.target_global ? "global." : ""}${link.target_table}`))];
}

export function blueprintTableStatus(source: Pick<BlueprintSource, "blueprint" | "created">, tableIndex: number, target: string, catalog?: BlueprintCreatedTable[]) {
  const inTarget = (table: BlueprintCreatedTable) => table.global || table.profile === target;
  const available = (catalog ?? Object.values(source.created ?? {})).filter(inTarget);
  const imported = source.blueprint.tables[tableIndex];
  const recorded = source.created?.[tableIndex];
  const created = recorded && inTarget(recorded)
    ? available.find((table) => table.global === recorded.global && table.name.toLowerCase() === recorded.name.toLowerCase())
    : undefined;
  const existing = created ?? available.find((table) => table.global === !!imported.global && table.name.toLowerCase() === imported.name.toLowerCase());
  return { existing, dependencies: blueprintTableDependencies(imported, available, source.blueprint.tables) };
}
