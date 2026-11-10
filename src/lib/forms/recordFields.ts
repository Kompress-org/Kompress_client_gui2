import { orderSourcedValueFields, parseValueSourceOptions } from "./sourcedValues.ts";
import { parseCompanionRole } from "../currencyConversion";
import { parseCompanyDirectory } from "./companies.ts";
import type { FieldDefinition } from "./state";
import type { FormTableScript } from "./scripts";
import { isAccountingAccountNumber } from "./accountSuggestions";
import { translate as tr } from "@/i18n";

const SYSTEM_COLUMNS = new Set(["id", "deleted", "created_at", "row_revision"]);

/**
 * Build the editable/display field model shared by the single-record form and
 * the multi-record grid. The server structure is intentionally kept at the
 * boundary because its generated JSON currently has both snake/camel variants.
 */
export function buildRecordFieldDefinitions(
  columns: any[],
  profileDetails?: any,
  tableName?: string,
  scripts: FormTableScript[] = [],
): FieldDefinition[] {
  const tableDetail = (profileDetails?.tables ?? []).find((table: any) => table.name === tableName);
  const columnBehaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
  const currentTypes: Record<string, string> = {};
  for (const column of tableDetail?.columns ?? []) {
    if (column.name) currentTypes[column.name] = column.field_type ?? column.fieldType ?? "";
  }

  const projections = new Map<string, { linkColumn: string; sourceColumn: string }>();
  for (const column of tableDetail?.columns ?? []) {
    const linked = column.linked_value;
    if (linked) projections.set(column.name, { linkColumn: linked.link_column, sourceColumn: linked.source_column });
  }

  const computedTargets = new Set(scripts.filter((script) => script.clientEvaluable).map((script) => script.targetColumn));
  const definitions: FieldDefinition[] = [];

  for (const column of columns) {
    const behavior = columnBehaviors[column.name];
    const hiddenFromForms = behavior?.hidden_from_forms ?? behavior?.hiddenFromForms ?? false;
    const sourceLink = Object.values(columnBehaviors).some((candidate: any) =>
      (candidate.value_source_options ?? []).some((option: any) => option.link_column === column.name));
    if (hiddenFromForms && !sourceLink) continue;
    if (SYSTEM_COLUMNS.has(column.name)) continue;
    const logicalType = currentTypes[column.name] ?? column.field_type ?? "";
    const isLink = logicalType.toLowerCase().startsWith("link(");
    const generatedFrom = behavior?.generated_from ?? behavior?.generatedFrom
      ?? column.generated_from ?? column.generatedFrom;
    // ACCOUNTING exposes its managed account relationship as a public account
    // number (for example 400015). The server resolves that text to account_id;
    // treating it as an ordinary link would leak the internal ID and make the
    // form depend on search access to ledger_accounts.
    const isAccountNumber = (isLink && isAccountingAccountNumber(logicalType, generatedFrom))
      || logicalType.toLowerCase() === "account"
      || (tableName === "ledger_accounts" && column.name === "number")
      || ["account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss"].includes(logicalType.toLowerCase());
    const linkTargetTable = isLink && !isAccountNumber ? logicalType.trim().slice(5, -1).toLowerCase() : undefined;
    const linkTargetDetail = linkTargetTable
      ? (profileDetails?.tables ?? []).find((table: any) => table.name === linkTargetTable)
      : undefined;
    const linkDisplayColumns: string[] = linkTargetDetail?.row_display_columns ?? linkTargetDetail?.rowDisplayColumns ?? [];
    const isComputedScript = computedTargets.has(column.name);
    // `generated` means a compound logical type created this physical column
    // (for example ACCOUNTING creates account/debit/credit). It does not mean
    // the value is server-owned. Only the explicit read_only signal and
    // computed scripts make a record field non-editable.
    const linkedValue = projections.get(column.name);
    const isComputed = !!(column.read_only ?? column.readOnly ?? behavior?.read_only ?? behavior?.readOnly) || !!linkedValue || isComputedScript;
    definitions.push({
      ...(hiddenFromForms ? { hiddenFromForms: true } : {}),
      ...(behavior?.sourced_by ? { sourcedBy: behavior.sourced_by } : {}),
      ...(behavior?.value_source_options?.length ? { valueSource: { options: parseValueSourceOptions(behavior.value_source_options, profileDetails?.tables) } } : {}),
      ...(logicalType === "company_source" && generatedFrom ? { companySource: {
        linkColumn: generatedFrom,
        options: (behavior?.company_source_options ?? []).flatMap((option: any) => {
          const directory = parseCompanyDirectory(option.directory);
          return directory === undefined ? [] : [{ value: option.value, directory }];
        }),
      } } : {}),
      originalDisplayName: column.name,
      displayName: isComputed ? `${column.name}${tr("record-field-auto-suffix")}` : column.name,
      dataKey: column.name,
      generatedFrom,
      generatedRole: parseCompanionRole(column.generated_role ?? 0),
      dataType: logicalType.toLowerCase().startsWith("account_revaluation_") || ["account_currency", "exchange_rate_mode"].includes(logicalType.toLowerCase()) ? logicalType.toLowerCase() : column.data_type ?? logicalType ?? "text",
      ...(["pricing_table_ref", "sales_table_ref", "bank_reconciliation_table_ref", "eshop_table_ref"].includes(logicalType.toLowerCase()) ? { catalogReference: "table" as const }
        : ["pricing_column_ref", "sales_column_ref", "bank_reconciliation_column_ref", "eshop_column_ref"].includes(logicalType.toLowerCase()) ? { catalogReference: "column" as const } : {}),
      isLink: isLink && !isAccountNumber,
      isAccountNumber,
      isComputed,
      linkTargetTable,
      ...(linkedValue ? { linkedValue } : {}),
      ...(isLink && !isAccountNumber ? { linkDisplayColumns, linkDisplayTypes: linkDisplayColumns.map((name) => linkTargetDetail?.columns?.find((column: any) => column.name === name)?.field_type ?? "text") } : {}),
    });
  }

  for (const definition of definitions) {
    const declaration = tableDetail?.columns?.find((column: any) => column.name === definition.dataKey);
    const dateColumn = declaration?.conversion?.date_column;
    const currencyColumn = columns.find((column: any) => column.name === definition.dataKey)?.currency_column;
    const currencySource = columns.find((column: any) => column.name === currencyColumn)?.currency_source_link;
    definition.conversionInputs = [dateColumn, currencyColumn, currencySource, ...(definition.generatedFrom === "accounting"
      ? definitions.filter((field) => field.generatedFrom === "accounting").map((field) => field.dataKey) : [])].filter((key): key is string => !!key);
  }

  for (const definition of [...definitions].filter((field) => field.isLink && !field.hiddenFromForms)) {
    const targetDetail = (profileDetails?.tables ?? []).find((table: any) => table.name === definition.linkTargetTable);
    const displayColumns = definition.linkDisplayColumns ?? [];
    for (let index = 1; index < displayColumns.length; index += 1) {
      const columnName = displayColumns[index];
      const columnType = (targetDetail?.columns ?? []).find((column: any) => column.name === columnName)?.field_type ?? "text";
      definitions.push({
        originalDisplayName: `${definition.linkTargetTable}.${columnName}`,
        displayName: `${definition.linkTargetTable}.${columnName}${tr("record-field-auto-suffix")}`,
        dataKey: `__link_display_${definition.dataKey}_${index}`,
        dataType: columnType,
        isLink: false,
        isComputed: true,
      });
    }
  }

  for (const candidate of profileDetails?.tables ?? []) {
    const dependencies: any[] = candidate.depends_on ?? candidate.dependsOn ?? [];
    for (const dependency of dependencies) {
      const dependencyTable = typeof dependency === "string" ? dependency : (dependency.table_name ?? dependency.tableName ?? "");
      if (dependencyTable !== tableName) continue;
      const childTable = candidate.name;
      const dataKey = `__child_${childTable}`;
      if (definitions.some((definition) => definition.dataKey === dataKey)) continue;
      definitions.push({
        originalDisplayName: childTable,
        displayName: `${childTable}${tr("record-field-children-suffix")}`,
        dataKey,
        dataType: "count",
        childReference: { table: childTable, column: dependency.column_name ?? dependency.columnName ?? "" },
        isLink: false,
        isComputed: true,
      });
    }
  }

  for (const companion of definitions.filter((field) => field.companySource)) {
    definitions.splice(definitions.indexOf(companion), 1);
    const parent = definitions.findIndex((field) => field.dataKey === companion.companySource!.linkColumn);
    definitions.splice(parent < 0 ? definitions.length : parent + 1, 0, companion);
  }
  return orderSourcedValueFields(definitions);
}
