import { invoke } from "@/shared/api/transport";
import { readRemovedNavigations, type TableDeletionNavigation } from "./lib/tableDeletion";
import type { LinkMode } from "@/tables/lib/linkMode";
import type { CarryDefaultChange, CarryRuleKind, CarryRules, CarryScope, CarryTransfer, EffectiveCarryRules } from "@/tables/lib/carryMappings";

/** Mirrors `kompress_app::field_info::FieldOriginKind`. */
export type ColumnOriginKind =
  | "link_lookup" | "link_copied" | "linked_value" | "script_strict" | "script_overridable"
  | "child_reference" | "ledger" | "fx" | "read_only" | "plain";

/** Mirrors `kompress_app::field_info::FieldFilterCategory`. */
export type ColumnFilterCategory = "editable" | "links" | "formulas" | "system";

/** Mirrors `kompress_app::field_info::FieldEditability`. */
export type ColumnEditability = "editable" | "auto_editable" | "read_only" | "locked";

/** Mirrors `kompress_app::field_info::ColumnLinkMode`. */
export type ColumnLinkMode = "lookup" | "copied";

/** Mirrors `common::script_operations::AggregateOperation`. */
export type ColumnAggregateOperation = "sum" | "min" | "max" | "count" | "count_distinct" | "any" | "all" | "count_rows" | "exists";

/** Mirrors `common::script_operations::LedgerEffectOperation`. */
export type ColumnLedgerEffectOperation = "add" | "sub" | "boolean" | "enum";

/** Mirrors `kompress_app::field_info::SourceScriptInfo`. */
export type SourceScriptInfo = {
  table: string;
  column: string;
  script: string;
  readable_formula: string;
  formula_preview: string;
  description: string;
};

/** Mirrors `kompress_app::field_info::LedgerSourceInfo`. */
export type LedgerSourceInfo = {
  operation: ColumnLedgerEffectOperation;
  table: string;
  column: string;
  link_column: string;
  date_column?: string | null;
  source_script?: SourceScriptInfo | null;
};

/** Mirrors `kompress_app::field_info::LedgerTargetInfo`. */
export type LedgerTargetInfo = {
  operation: ColumnLedgerEffectOperation;
  target_table: string;
  target_column: string;
  link_column: string;
  date_column?: string | null;
};

/** Mirrors `kompress_app::field_info::ScriptInputKind`. */
export type ScriptInputKind =
  | { kind: "this_row"; column: string; source_script: SourceScriptInfo | null; source_ledger?: LedgerSourceInfo[] }
  | { kind: "linked_column"; link_column: string; target_table: string; column: string; source_script: SourceScriptInfo | null; source_ledger?: LedgerSourceInfo[] }
  | { kind: "related_aggregate"; operation: ColumnAggregateOperation; via_table: string; column: string | null }
  | { kind: "quantity_effect"; operation: ColumnLedgerEffectOperation; target_table: string; column: string };

/** Mirrors `kompress_app::field_info::LinkedValueSource`. */
export type LinkedValueSource = {
  link_column: string;
  source_column: string;
  source_table: string | null;
  mode: ColumnLinkMode | null;
  source_script: SourceScriptInfo | null;
};

/** Mirrors `kompress_app::field_info::ChildReferenceInfo`. */
export type ChildReferenceInfo = { profile: string; table: string; link_column: string };

/** Mirrors `kompress_app::field_info::ColumnScriptInfo`. */
export type ColumnScriptInfo = {
  id: number;
  script: string;
  readable_formula: string;
  formula_preview: string;
  description: string;
  client_evaluable: boolean;
  overridable: boolean;
  inputs: ScriptInputKind[];
};

/** Mirrors `kompress_app::field_info::ColumnValidationRules`. */
export type ColumnValidationRules = {
  required: boolean;
  required_by: string[];
  locked: boolean;
  min_length: number | null;
  max_length: number | null;
  has_pattern: boolean;
  pattern_description: string | null;
  allowed_values: string[];
  mask_pattern: string | null;
  external_validation: boolean;
};

/** Mirrors `kompress_app::field_info::ColumnCarryRule`. */
export type ColumnCarryRule =
  | { rule: "copy"; source_column: string | null }
  | { rule: "increment"; source_column: string | null }
  | { rule: "sticky" }
  | { rule: "today" }
  | { rule: "clear" };

/** Mirrors `kompress_app::field_info::BooleanLedgerOperator`. */
export type ColumnBooleanLedgerOperator = "any" | "all";

/** Mirrors `kompress_app::field_info::ColumnInfo`: everything the record form and grid show about one column. */
export type ColumnInfo = {
  name: string;
  declared_type: string;
  storage_type: string | null;
  origin: ColumnOriginKind;
  filter_category: ColumnFilterCategory;
  editability: ColumnEditability;
  link_target: string | null;
  link_mode: ColumnLinkMode | null;
  link_display_script: SourceScriptInfo | null;
  coupled_linked_columns: string[];
  linked_value: LinkedValueSource | null;
  script: ColumnScriptInfo | null;
  used_by: string[];
  child_reference: ChildReferenceInfo | null;
  unique: boolean;
  unique_with?: string[][];
  rounded: boolean;
  quantity_ledger: boolean;
  boolean_ledger: ColumnBooleanLedgerOperator | null;
  ledger_sources?: LedgerSourceInfo[];
  ledger_targets?: LedgerTargetInfo[];
  fixed_currency: string | null;
  validation: ColumnValidationRules | null;
  carry: ColumnCarryRule | null;
};

export type TableDeletionRemovalKind = "script" | "validationRule";
export type TableDeletionBlockerKind = "hasRows" | "rowHistory" | "incomingLink" | "linkedValueSource" | "scriptReads" | "ledgerPosting" | "carriedTable" | "module";
export interface TableDeletionPlan {
  tableRevision: string;
  removedNavigations: TableDeletionNavigation[];
  removals: { kind: TableDeletionRemovalKind; column: string; description: string }[];
  blockers: { kind: TableDeletionBlockerKind; profileName: string; table: string; column: string; message: string }[];
}

export type GeneratedColumnAlias = { generated_name: string; alias: string };
export type LinkedValueDefinition = { link_column: string; source_column: string; mode: LinkMode; overridable?: boolean };
export type ChildReferenceDefinition = { profile_name: string; table_name: string; link_column: string };
export type ExchangeRateDefinition = { currency_column: string; basis_date_column: string };
export type LedgerPostingDefinition = { link_column: string; target_column: string; date_column: string; direction?: number };
export type RowCurrencyDefinition = { column: string; fill: number; source_link_column: string; source_column: string };
export type AccountingDefinition = { name_column: string; tax_point_date_column: string; accounting_amount_column: string };

export type LinkCondition = { linked_column: string; own_column: string };

export type TableColumnDefinition = {
  link_conditions?: LinkCondition[];
  name: string;
  field_type?: string;
  link_mode?: LinkMode;
  rounding?: 0 | 1;
  quantity_ledger?: boolean;
  currency?: string;
  required?: boolean;
  unique?: boolean;
  boolean_ledger?: 0 | 1 | 2;
  linked_value?: LinkedValueDefinition | null;
  row_currency?: RowCurrencyDefinition | null;
  exchange_rate?: ExchangeRateDefinition | null;
  ledger_postings?: LedgerPostingDefinition[];
  accounting?: AccountingDefinition | null;
};

export type CreateTableRequest = {
  table_name: string;
  columns: TableColumnDefinition[];
  indexes: string[];
  unique_groups: { columns: string[] }[];
  profile_name: string;
  row_display_columns: string[];
  accounting_currency: string;
  rate_source_id: string;
  foreign_currencies: string[];
  global: boolean;
  generated_aliases: GeneratedColumnAlias[];
};
export type TablePolicyAction =
  | { kind: "read" }
  | { kind: "owner"; column: string | null; expected: number }
  | { kind: "negative_balance"; column: string; allowed: boolean; expected: number };
export type TablePolicy = {
  kind: "policy"; revision: number; restricted: string[];
};
export type TablePolicyResult =
  | TablePolicy
  | { kind: "blocked"; records: string[]; more: boolean };

export type CreateTableResponse = { success: boolean; sql: string };

export type CarryRulesResponse = EffectiveCarryRules & { rules: CarryRules; row_version: number; can_edit_defaults: boolean };
type SavedCarryRules = { carry: CarryRulesResponse; written_row_version: number | null };

export const tablesApi = {
  getTableCatalog: (profileName?: string) => invoke<any>("get_table_catalog", { profileName }),
  getTableStructure: (profileName: string, tableName: string) => invoke<any>("get_table_structure", { profileName, tableName }),
  /** Columns described by `kompress_app::field_info`; the structure and definitions come from `metadataProfileName` when given. */
  getTableColumnInfo: (profileName: string, tableName: string, metadataProfileName?: string) =>
    invoke<ColumnInfo[]>("get_table_column_info", { profileName, tableName, metadataProfileName }),
  getTableDefinition: (profileName: string, tableName: string) => invoke<any>("get_table_definition", { profileName, tableName }),
  putTableDefinition: (payload: any) => invoke<any>("put_table_definition", { payload }),
  addTableColumns: (payload: any) => invoke<any>("add_table_columns", { payload }),
  getTableDeletionPlan: async (profileName: string, tableName: string) => {
    const plan = await invoke<TableDeletionPlan>("get_table_deletion_plan", { profileName, tableName });
    const removedNavigations = readRemovedNavigations(plan.removedNavigations);
    if (!removedNavigations) throw { i18n_key: "td-delete-plan-invalid" };
    return { ...plan, removedNavigations };
  },
  deleteTable: (profileName: string, tableName: string, plan: TableDeletionPlan) =>
    invoke<{ success: boolean; message: string }>("delete_table", {
      profileName, tableName, expectedTableRevision: plan.tableRevision, expectedRemovedNavigations: plan.removedNavigations,
    }),
  getColumnHistory: (profileName: string, tableName?: string) => invoke<any>("get_column_history", { profileName, tableName }),
  setColumnPresentation: (payload: any) => invoke<any>("set_column_presentation", { payload }),
  setRowDisplayColumns: (payload: any) => invoke<any>("set_row_display_columns", { payload }),
  setTableUniqueGroups: (payload: any) => invoke<any>("set_table_unique_groups", { payload }),
  setTableIndexes: (payload: any) => invoke<any>("set_table_indexes", { payload }),
  setColumnRequired: (payload: any) => invoke<any>("set_column_required", { payload }),
  setColumnLedgerPostings: (payload: any) => invoke<any>("set_column_ledger_postings", { payload }),
  setColumnUnique: (payload: any) => invoke<any>("set_column_unique", { payload }),
  setColumnOptionAliases: (payload: any) => invoke<any>("set_column_option_aliases", { payload }),
  setColumnFormVisibility: (payload: any) => invoke<any>("set_column_form_visibility", { payload }),
  getTableQrInputConfig: (profileName: string, tableName: string) =>
    invoke<{ config: { enabled: boolean; field_mappings: Array<{ qr_field: string; column_name: string }> }; table_revision: number }>(
      "get_table_qr_input_config",
      { profileName, tableName },
    ),
  setTableQrInputConfig: (
    profileName: string,
    tableName: string,
    config: { enabled: boolean; field_mappings: Array<{ qr_field: string; column_name: string }> },
    expectedRowVersion: number,
  ) =>
    invoke<{ config: { enabled: boolean; field_mappings: Array<{ qr_field: string; column_name: string }> }; table_revision: number }>(
      "set_table_qr_input_config",
      { profileName, tableName, config, expectedRowVersion },
    ),
  createTable: (payload: CreateTableRequest, ownerLinkColumn: string | null, nonnegativeLedgerColumns: string[]) =>
    invoke<CreateTableResponse>("create_table", { payload, ownerLinkColumn, nonnegativeLedgerColumns }),
  tablePolicy: (profileName: string, tableName: string, action: TablePolicyAction) =>
    invoke<TablePolicyResult>("table_policy", { profileName, tableName, action }),
  listColumnTypes: () => invoke<any>("list_column_types"),

  getCarryRules: (profile: string, table: string) => invoke<CarryRulesResponse>("get_carry_rules", { profile, table }),
  saveCarryRules: (profile: string, table: string, scope: CarryScope, transfers: CarryTransfer[], expectedRowVersion: number) =>
    invoke<SavedCarryRules>("save_carry_rules", { profile, table, scope, transfers, expectedRowVersion }),
  resetMyCarryRules: (profile: string, table: string) => invoke<CarryRulesResponse>("reset_my_carry_rules", { profile, table }),
  carryDefaultChanges: (rules: CarryRules) => invoke<CarryDefaultChange[]>("carry_default_changes", { rules }),
  carryRuleOptions: (fieldTypes: Record<string, string>) => invoke<Record<string, CarryRuleKind[]>>("carry_rule_options", { fieldTypes }),
  getRecordNavigation: (tablePath: string) =>
    invoke<{ global: "id" | "position"; table_override: "id" | "position" | null; effective: "id" | "position" }>("get_record_navigation", { tablePath }),
  setRecordNavigation: (tablePath: string, mode: "inherit" | "id" | "position") =>
    invoke<{ global: "id" | "position"; table_override: "id" | "position" | null; effective: "id" | "position" }>("set_record_navigation", { tablePath, mode }),
  setDefaultRecordNavigation: (mode: "id" | "position") => invoke<{ saved: boolean }>("set_default_record_navigation", { mode }),
};
