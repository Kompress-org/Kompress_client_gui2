export type ProjectionSourceColumn = {
  name: string;
  fieldType: string;
  currency: string;
};

export type ProjectionSourceTable = {
  name: string;
  columns: ProjectionSourceColumn[];
};

export type ProjectionLink = {
  name: string;
  target: string;
};

const PROJECTION_ATOMIC_TYPES = new Set([
  "text",
  "account_group",
  "account_balance_side",
  "account_statement_class",
  "boolean",
  "credit_card",
  "email_address",
  "duration",
  "period",
  "numeric",
  "int",
  "bigint",
  "money",
  "date",
  "time",
  "instant",
  "raw_datetime",
  "gtin_8",
  "gtin_12",
  "gtin_13",
  "gtin_14",
]);

export function linkTargetFromFieldType(fieldType: unknown): string {
  const match = String(fieldType ?? "").trim().match(/^link\((.+)\)$/i);
  return match?.[1]?.trim() ?? "";
}

export function projectionLinkFromFieldType(fieldType: unknown, linkNames: string[] = []): string {
  const match = String(fieldType ?? "").trim().match(/^from\((.+)\)$/i);
  const reference = match?.[1]?.trim() ?? "";
  const knownLink = [...linkNames].sort((left, right) => right.length - left.length)
    .find((linkName) => reference.startsWith(`${linkName}.`));
  return knownLink ?? reference.split(".")[0] ?? "";
}

export function projectionLinksFromColumns(columns: Array<{ name: unknown; field_type?: unknown; fieldType?: unknown }>): ProjectionLink[] {
  return columns.map((column) => ({
    name: String(column.name),
    target: linkTargetFromFieldType(column.field_type ?? column.fieldType),
  })).filter((column) => column.target);
}

export function projectionLinksForTableFromCatalog(catalog: any, tableName: string): ProjectionLink[] {
  const table = (catalog?.tables ?? catalog ?? []).find((candidate: any) => String(candidate.name) === tableName);
  const links = (table?.depends_on ?? table?.dependsOn ?? []).map((dependency: any) => ({
    name: String(dependency.column_name ?? dependency.columnName ?? ""),
    target: String(dependency.table_name ?? dependency.tableName ?? ""),
  })).filter((link: ProjectionLink) => link.name && link.target);
  return links.filter((link: ProjectionLink, index: number) => links.findIndex((candidate: ProjectionLink) => candidate.name === link.name && candidate.target === link.target) === index);
}

export function linkTargetsFromCatalog(catalog: any, currentTable = "", sourceIsGlobal = false): string[] {
  const targets = (catalog?.tables ?? catalog ?? []).filter((table: any) => {
    const name = String(table.name ?? "");
    if (!name || name === currentTable || name === "ledger_accounts") return false;
    if (!sourceIsGlobal) return true;
    return !!table.global || (table.table_kind ?? table.tableKind) === "system";
  }).map((table: any) => String(table.name));
  return Array.from(new Set<string>(targets)).sort();
}

export function projectionSourceTablesFromDetails(details: any, linkTargets: string[]): ProjectionSourceTable[] {
  const allowedTargets = new Set(linkTargets);
  return (details?.tables ?? []).filter((table: any) => allowedTargets.has(String(table.name))).map((table: any) => {
    const behaviors = table.column_behaviors ?? table.columnBehaviors ?? {};
    const columns = (table.columns ?? []).filter((column: any) => {
      const behavior = behaviors[column.name] ?? {};
      const fieldType = String(column.field_type ?? column.fieldType ?? column.type ?? "").trim().toLowerCase();
      const generatedFrom = String(behavior.generated_from ?? behavior.generatedFrom ?? column.generated_from ?? column.generatedFrom ?? "");
      const quantityLedger = !!(column.quantity_ledger ?? column.quantityLedger ?? behavior.quantity_ledger ?? behavior.quantityLedger);
      const booleanLedger = Number(column.boolean_ledger ?? column.booleanLedger ?? behavior.boolean_ledger ?? behavior.booleanLedger ?? 0);
      return PROJECTION_ATOMIC_TYPES.has(fieldType) && !generatedFrom.includes(".") && !quantityLedger && booleanLedger === 0;
    }).map((column: any) => ({
      name: String(column.name),
      fieldType: String(column.field_type ?? column.fieldType ?? column.type ?? "text"),
      currency: String(column.currency ?? ""),
    }));
    return { name: String(table.name), columns };
  }).filter((table: ProjectionSourceTable) => table.name && table.columns.length > 0);
}
