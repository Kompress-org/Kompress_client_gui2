export function isLinkedValueType(type: string): boolean {
  return type === "from";
}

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

const PROJECTION_SOURCE_TYPES = new Set([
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
  "phone",
  "phone_extension",
  "phone_type",
  "phone_country",
  "phone_calling_code",
  "iban",
  "iban_country",
  "iban_bban",
  "iban_bank_identifier",
  "iban_branch_identifier",
]);

const CURRENCY_SOURCE_TYPES = new Set(["currency", "account_currency"]);

export function linkTargetFromFieldType(fieldType: unknown): string {
  const match = String(fieldType ?? "").trim().match(/^link\((.+)\)$/i);
  return match?.[1]?.trim() ?? "";
}

export function projectionLinkFromColumn(column: { linked_value?: any; linkedValue?: any }): string {
  const linkedValue = column.linked_value ?? column.linkedValue;
  return String(linkedValue?.link_column ?? linkedValue?.linkColumn ?? "");
}

export function projectionLinksFromColumns(columns: Array<{ name: unknown; field_type?: unknown; fieldType?: unknown }>): ProjectionLink[] {
  return columns.map((column) => ({
    name: String(column.name),
    target: linkTargetFromFieldType(column.field_type ?? column.fieldType),
  })).filter((column) => column.target);
}

/** Only direct links can own rows. Link mode and requiredness are independent. */
export function ownerLinks(
  columns: Array<{ name: string; field_type?: string; generated?: boolean; linked_value?: unknown; child_reference?: unknown }>,
  targets: string[],
): ProjectionLink[] {
  const available = new Set(targets.map((target) => target.toLowerCase()));
  return projectionLinksFromColumns(columns.filter((column) =>
    !column.generated && !column.linked_value && !column.child_reference))
    .filter((link) => available.has(link.target.toLowerCase()));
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
    return table.global === true;
  }).map((table: any) => String(table.name));
  return Array.from(new Set<string>(targets)).sort();
}

export type LedgerTarget = ProjectionSourceColumn & { currencyFill?: number; ledger: "quantity" | "boolean" | "enum" };
export type LedgerTargetTable = { name: string; columns: LedgerTarget[] };

/** The ledger columns of each linked table, which a ledger posting can post into. */
export function ledgerTargetTablesFromDetails(details: any, linkTargets: string[]): LedgerTargetTable[] {
  const allowedTargets = new Set(linkTargets);
  return (details?.tables ?? []).filter((table: any) => allowedTargets.has(String(table.name))).map((table: any) => ({
    name: String(table.name),
    columns: (table.columns ?? []).flatMap((column: any): LedgerTarget[] => {
      const fieldType = String(column.field_type ?? column.fieldType ?? "");
      const ledger = (column.quantity_ledger ?? column.quantityLedger) ? "quantity"
        : (column.boolean_ledger ?? column.booleanLedger) ? "boolean"
        : fieldType.trim().toLowerCase().startsWith("enum_ledger") ? "enum" : null;
      return ledger ? [{ name: String(column.name), fieldType, currency: String(column.currency ?? ""), ...(column.row_currency ? { currencyFill: column.row_currency.fill } : {}), ledger }] : [];
    }),
  })).filter((table: LedgerTargetTable) => table.columns.length > 0);
}

/** The columns the server accepts as a currency source, per linked table. */
export function currencySourceTablesFromDetails(details: any, linkTargets: string[]): ProjectionSourceTable[] {
  const allowedTargets = new Set(linkTargets);
  return (details?.tables ?? []).filter((table: any) => allowedTargets.has(String(table.name))).map((table: any) => ({
    name: String(table.name),
    columns: (table.columns ?? []).filter((column: any) => {
      return CURRENCY_SOURCE_TYPES.has(String(column.field_type ?? column.fieldType ?? column.type ?? "").trim().toLowerCase());
    }).map((column: any) => ({
      name: String(column.name),
      fieldType: String(column.field_type ?? column.fieldType ?? column.type ?? ""),
      currency: "",
    })),
  }));
}

export function projectionSourceTablesFromDetails(details: any, linkTargets: string[]): ProjectionSourceTable[] {
  const allowedTargets = new Set(linkTargets);
  return (details?.tables ?? []).filter((table: any) => allowedTargets.has(String(table.name))).map((table: any) => {
    const columns = (table.columns ?? []).filter((column: any) => {
      const fieldType = String(column.field_type ?? column.fieldType ?? column.type ?? "").trim().toLowerCase();
      return PROJECTION_SOURCE_TYPES.has(fieldType) || !!linkTargetFromFieldType(fieldType);
    }).map((column: any) => ({
      name: String(column.name),
      fieldType: String(column.field_type ?? column.fieldType ?? column.type ?? "text"),
      currency: String(column.currency ?? ""),
    }));
    return { name: String(table.name), columns };
  }).filter((table: ProjectionSourceTable) => table.name && table.columns.length > 0);
}
