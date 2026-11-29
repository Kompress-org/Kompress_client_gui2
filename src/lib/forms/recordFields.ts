import { isOverridableScript, isStrictScript } from "./scripts";
import { LinkMode } from "../linkMode.ts";
import { parseCompanionRole } from "../currencyConversion";
import { parseCompanyDirectory } from "./companies.ts";
import type { FieldDefinition } from "./state";
import type { FormTableScript } from "./scripts";
import type { ColumnInfo } from "@/api/tauri";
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
  columnInfo: ColumnInfo[] = [],
): FieldDefinition[] {
  const tableDetail = (profileDetails?.tables ?? []).find((table: any) => table.name === tableName);
  const columnBehaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
  const detailColumns = new Map<string, any>();
  for (const column of tableDetail?.columns ?? []) {
    if (column.name) detailColumns.set(column.name, column);
  }

  const projections = new Map<string, NonNullable<FieldDefinition["linkedValue"]>>();
  for (const column of tableDetail?.columns ?? []) {
    const linked = column.linked_value;
    if (!linked) continue;
    const mode = linked.mode === LinkMode.Copied ? LinkMode.Copied : linked.mode === LinkMode.Lookup ? LinkMode.Lookup : undefined;
    const sourceTable: string | undefined = linked.source_table ?? linked.sourceTable
      ?? columns.find((candidate: any) => candidate.name === linked.link_column)?.link_target ?? undefined;
    projections.set(column.name, {
      linkColumn: linked.link_column,
      sourceColumn: linked.source_column,
      ...(mode === undefined ? {} : { mode }),
      ...(sourceTable ? { sourceTable } : {}),
    });
  }

  const computedTargets = new Set(scripts.filter((script) => script.clientEvaluable && isStrictScript(script)).map((script) => script.targetColumn));
  const overridableTargets = new Set(scripts.filter((script) => script.clientEvaluable && isOverridableScript(script)).map((script) => script.targetColumn));
  const definitions: FieldDefinition[] = [];

  for (const column of columns) {
    const behavior = columnBehaviors[column.name];
    const hiddenFromForms = behavior?.hidden_from_forms ?? behavior?.hiddenFromForms ?? false;
    if (hiddenFromForms) continue;
    if (SYSTEM_COLUMNS.has(column.name)) continue;
    const tableDetailColumn = detailColumns.get(column.name);
    const logicalType = tableDetailColumn?.field_type ?? tableDetailColumn?.fieldType ?? column.field_type ?? column.fieldType ?? "";
    const childRef = column.child_reference ?? column.childReference ?? tableDetailColumn?.child_reference ?? tableDetailColumn?.childReference;
    if (childRef) {
      definitions.push({
        originalDisplayName: column.name,
        displayName: `${column.name}${tr("record-field-children-suffix")}`,
        dataKey: column.name,
        fieldType: logicalType || "child_reference",
        dataType: "count",
        childReference: {
          table: childRef.table_name ?? childRef.tableName,
          column: childRef.link_column ?? childRef.linkColumn,
          profile: childRef.profile_name ?? childRef.profileName,
        },
        isLink: false,
        isComputed: true,
      });
      continue;
    }
    const generatedFrom = behavior?.generated_from ?? behavior?.generatedFrom
      ?? column.generated_from ?? column.generatedFrom;
    // Tauri parses the column type. An account number is never a link: the
    // server resolves its text to account_id, so treating it as one would leak
    // the internal ID and make the form depend on search access to ledger_accounts.
    const isAccountNumber = column.account_number === true;
    const linkTargetTable: string | undefined = column.link_target ?? undefined;
    const isLink = !!linkTargetTable;
    const linkTargetDetail = linkTargetTable
      ? (profileDetails?.tables ?? []).find((table: any) => table.name === linkTargetTable)
      : undefined;
    const linkDisplayColumns: string[] = linkTargetDetail?.row_display_columns ?? linkTargetDetail?.rowDisplayColumns ?? [];
    const isComputedScript = computedTargets.has(column.name);
    const overridableScript = !isComputedScript && overridableTargets.has(column.name);
    // `generated` means a compound logical type created this physical column
    // (for example ACCOUNTING creates account/debit/credit). It does not mean
    // the value is server-owned. Only the explicit read_only signal and
    // computed scripts make a record field non-editable.
    const linkedValue = projections.get(column.name);
    const script = scripts.find((candidate) => candidate.targetColumn === column.name);
    const schemaFlag = (snake: string, camel: string) => tableDetailColumn?.[snake] ?? tableDetailColumn?.[camel] ?? column[snake] ?? column[camel];
    const booleanLedger = Number(schemaFlag("boolean_ledger", "booleanLedger") ?? 0);
    const isComputed = !!(column.read_only ?? column.readOnly ?? behavior?.read_only ?? behavior?.readOnly) || !!linkedValue || isComputedScript;
    definitions.push({
      ...(logicalType === "company_source" && generatedFrom ? { companySource: {
        linkColumn: generatedFrom,
        options: (behavior?.company_source_options ?? []).flatMap((option: any) => {
          const directory = parseCompanyDirectory(option.directory);
          return directory === undefined ? [] : [{ value: option.value, directory }];
        }),
      } } : {}),
      originalDisplayName: column.name,
      displayName: linkedValue ? `${column.name}${tr("record-field-linked-suffix")}` : isComputed ? `${column.name}${tr("record-field-auto-suffix")}` : column.name,
      dataKey: column.name,
      ...(logicalType ? { fieldType: logicalType } : {}),
      generatedFrom,
      generatedRole: parseCompanionRole(column.generated_role ?? 0),
      dataType: logicalType.toLowerCase().startsWith("account_revaluation_") || ["account_currency", "exchange_rate_mode"].includes(logicalType.toLowerCase()) ? logicalType.toLowerCase() : column.data_type ?? logicalType ?? "text",
      ...(["pricing_table_ref", "sales_table_ref", "bank_reconciliation_table_ref", "eshop_table_ref"].includes(logicalType.toLowerCase()) ? { catalogReference: "table" as const }
        : ["pricing_column_ref", "sales_column_ref", "bank_reconciliation_column_ref", "eshop_column_ref"].includes(logicalType.toLowerCase()) ? { catalogReference: "column" as const } : {}),
      isLink,
      ...(isLink ? { linkMode: column.link_mode as LinkMode } : {}),
      isAccountNumber,
      isComputed,
      ...(overridableScript ? { overridableScript: true } : {}),
      currencyChoice: !isComputed && column.currency_choice === true,
      linkTargetTable,
      ...(linkedValue ? { linkedValue } : {}),
      ...(script ? { script } : {}),
      ...(schemaFlag("unique", "unique") === true ? { unique: true } : {}),
      ...(Number(schemaFlag("rounding", "rounding") ?? 0) > 0 || schemaFlag("rounded", "rounded") === true ? { rounded: true } : {}),
      ...(schemaFlag("quantity_ledger", "quantityLedger") === true ? { quantityLedger: true } : {}),
      ...(booleanLedger > 0 ? { booleanLedger } : {}),
      ...(isLink ? { linkDisplayColumns, linkDisplayTypes: linkDisplayColumns.map((name) => linkTargetDetail?.columns?.find((column: any) => column.name === name)?.field_type ?? "text") } : {}),
    });
  }

  for (const definition of definitions) {
    if (definition.childReference) continue;
    const declaration = detailColumns.get(definition.dataKey);
    const dateColumn = declaration?.conversion?.date_column;
    const amountColumn = columns.find((column: any) => column.name === definition.dataKey);
    const currencyColumn = amountColumn?.currency_column;
    const currencySource = amountColumn?.currency_source_link || columns.find((column: any) => column.name === currencyColumn)?.currency_source_link;
    definition.conversionInputs = [dateColumn, currencyColumn, currencySource, ...(definition.generatedFrom === "accounting"
      ? definitions.filter((field) => field.generatedFrom === "accounting").map((field) => field.dataKey) : [])].filter((key): key is string => !!key);
  }

  for (const definition of [...definitions].filter((field) => field.isLink)) {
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

  for (const companion of definitions.filter((field) => field.companySource)) {
    definitions.splice(definitions.indexOf(companion), 1);
    const parent = definitions.findIndex((field) => field.dataKey === companion.companySource!.linkColumn);
    definitions.splice(parent < 0 ? definitions.length : parent + 1, 0, companion);
  }
  const infoByKey = new Map(columnInfo.map((info) => [info.name, info]));
  for (const definition of definitions) {
    const info = infoByKey.get(definition.dataKey);
    if (info) definition.columnInfo = info;
  }
  return definitions;
}
