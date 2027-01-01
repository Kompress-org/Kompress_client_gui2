// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type AccountingDefinition = {
  name_column: string;
  tax_point_date_column: string;
  accounting_amount_column: string;
};

export type AccountingDefinitionInput = {
  name_column?: string;
  tax_point_date_column?: string;
  accounting_amount_column?: string;
};

export type AddTableColumnsRequestInput = {
  profile_name: string;
  table_name: string;
  columns: ColumnDefinitionInput[];
  indexes: string[];
  generated_aliases: GeneratedColumnAlias[];
  nonnegative_ledger_columns?: string[];
};

export type AliasChangeHistoryEntry = {
  id: Int64;
  change_set_id: string;
  alias_kind: AliasChangeKind;
  profile_name: string;
  table_definition_id: Int64;
  table_name: string;
  column_id: Int64 | null;
  column_name: string;
  option_value: string | null;
  old_alias: string | null;
  new_alias: string | null;
  changed_by_user_id: string | null;
  changed_by_user_name: string | null;
  changed_at: string;
};

export const AliasChangeKind = { Unspecified: 0, Column: 1, Option: 2 } as const;
export type AliasChangeKind = (typeof AliasChangeKind)[keyof typeof AliasChangeKind];

export const BooleanLedgerOperator = { Unspecified: 0, Any: 1, All: 2 } as const;
export type BooleanLedgerOperator = (typeof BooleanLedgerOperator)[keyof typeof BooleanLedgerOperator];

export type ChildReferenceDefinition = {
  profile_name: string;
  table_name: string;
  link_column: string;
};

export type ColumnDefinitionInput = {
  name?: string;
  field_type?: string;
  rounding?: MoneyRounding;
  quantity_ledger?: boolean;
  currency?: string;
  required?: boolean;
  unique?: boolean;
  link_mode?: LinkMode;
  boolean_ledger?: BooleanLedgerOperator;
  linked_value?: LinkedValueDefinitionInput | null;
  row_currency?: RowCurrencyDefinition | null;
  ledger_postings?: LedgerPostingDefinitionInput[];
  child_reference?: ChildReferenceDefinition | null;
  accounting?: AccountingDefinitionInput | null;
  exchange_rate?: ExchangeRateDefinition | null;
  link_conditions?: LinkCondition[];
};

export type ColumnPresentation = {
  column_id: Int64;
  alias: string;
};

export const ColumnTypeSpelling = { Bare: 0, Link: 2, Options: 3 } as const;
export type ColumnTypeSpelling = (typeof ColumnTypeSpelling)[keyof typeof ColumnTypeSpelling];

export type CopyProfileRequest = {
  source_profile_name: string;
  target_profile_name: string;
  table_names: string[];
};

export type CopyProfileResponse = {
  success: boolean;
  message: string;
  tables_copied: number;
  scripts_copied: number;
};

export type CreateInvoiceTemplateTableResponse = {
  success: boolean;
  tables: GeneratedInvoiceTemplateTable[];
  template_revision_id: Int64;
};

export type CreateProfileResponse = {
  profile_id: Int64;
};

export type DeleteProfileResponse = {
  success: boolean;
  message: string;
  tables_deleted: number;
};

export type DeleteTableResponse = {
  success: boolean;
  message: string;
};

export type EmptyTableColumnColumnInput = { ExistingColumnId: Int64 } | { NewColumn: ColumnDefinitionInput };

export type EmptyTableColumnInput = {
  column?: EmptyTableColumnColumnInput | null;
};

export type EmptyTableDefinitionInput = {
  columns: EmptyTableColumnInput[];
};

export type ExchangeRateDefinition = {
  currency_column: string;
  basis_date_column: string;
};

export type GeneratedColumnAlias = {
  generated_name: string;
  alias: string;
};

export type GeneratedInvoiceTemplateTable = {
  table_name: string;
  collection_path: string;
  parent_table_name: string;
  sql: string;
};

export type GetAliasChangeHistoryResponse = {
  profile_name: string;
  entries: AliasChangeHistoryEntry[];
};

export type GetTableCatalogResponse = {
  tables: ProfileTreeResponseTable[];
};

export type InvoiceTemplateFieldBindingInput = {
  field_path: string;
  collection_path: string;
  column_name: string;
  module_role?: ModuleColumnRole | null;
  source_table_name: string;
  source_column_name: string;
};

export type LedgerPostingDefinition = {
  link_column: string;
  target_column: string;
  date_column: string;
  direction: LedgerPostingDirection;
};

export type LedgerPostingDefinitionInput = {
  link_column?: string;
  target_column?: string;
  date_column?: string;
  direction?: LedgerPostingDirection;
};

export const LedgerPostingDirection = { Add: 0, Subtract: 1 } as const;
export type LedgerPostingDirection = (typeof LedgerPostingDirection)[keyof typeof LedgerPostingDirection];

export type LinkCondition = {
  linked_column: string;
  own_column: string;
};

export const LinkMode = { Lookup: 0, Copied: 1 } as const;
export type LinkMode = (typeof LinkMode)[keyof typeof LinkMode];

export type LinkModeName = "Lookup" | "Copied";

export type LinkedValueDefinitionInput = {
  link_column?: string;
  source_column?: string;
  mode?: LinkMode;
  overridable?: boolean;
};

export type ListColumnTypesResponse = {
  column_types: ListColumnTypesResponseColumnType[];
  currency_codes: string[];
};

export type ListColumnTypesResponseColumnType = {
  name: string;
  sql_type: string;
  declarable: boolean;
  compound: boolean;
  spelling: ColumnTypeSpelling;
  requires_currency: boolean;
  creation_only: boolean;
  allows_quantity_ledger: boolean;
  allows_boolean_ledger: boolean;
  allows_unique: boolean;
  group: string;
  generated_columns: ListColumnTypesResponseColumnTypeGeneratedColumn[];
};

export type ListColumnTypesResponseColumnTypeGeneratedColumn = {
  name: string;
  field_type: string;
  inherits_currency: boolean;
};

export const ManagedTableKind = { Unspecified: 0, Dynamic: 1, SystemEditable: 2, SystemLocked: 3 } as const;
export type ManagedTableKind = (typeof ManagedTableKind)[keyof typeof ManagedTableKind];

export type ModuleColumnRole = {
  module_id: string;
  name: string;
};

export type ModuleColumnRoleDescriptor = {
  name: string;
  field_type: string;
};

export const ModuleDataAccessDecision = { Unspecified: 0, Allow: 1, Revoke: 2 } as const;
export type ModuleDataAccessDecision = (typeof ModuleDataAccessDecision)[keyof typeof ModuleDataAccessDecision];

export type ModuleDataAccessRequest = {
  requesting_module: string;
  data_export: ModuleDataExport | null;
  granted: boolean;
};

export type ModuleDataAccessUpdateInput = {
  requesting_module: string;
  export_id?: ModuleDataExportId | null;
  decision: ModuleDataAccessDecision;
};

export type ModuleDataExport = {
  id: ModuleDataExportId | null;
  description: string;
  translations: Record<string, string>;
};

export type ModuleDataExportId = {
  providing_module: string;
  name: string;
  version: number;
};

export type ModuleDescriptor = {
  id: string;
  exclusive_roles: ModuleRole[];
  field_types: ModuleFieldType[];
  column_roles: ModuleColumnRoleDescriptor[];
};

export type ModuleFieldType = {
  name: string;
  required_modules: string[];
};

export const ModuleRole = { Unspecified: 0, AccountingEngine: 1, YearCarry: 2 } as const;
export type ModuleRole = (typeof ModuleRole)[keyof typeof ModuleRole];

export type ModuleTableGroup = {
  id: string;
  title: string;
  translations: Record<string, string>;
};

export const MoneyRounding = { None: 0, HalfUp: 1 } as const;
export type MoneyRounding = (typeof MoneyRounding)[keyof typeof MoneyRounding];

export type OptionValueAlias = {
  value: string;
  alias: string;
};

export type PostTableDefinitionRequestInput = {
  table_name: string;
  columns: ColumnDefinitionInput[];
  indexes: string[];
  unique_groups: UniqueGroup[];
  profile_name: string;
  row_display_columns: string[];
  accounting_currency: string;
  rate_source_id: string;
  foreign_currencies: string[];
  global: boolean;
  generated_aliases: GeneratedColumnAlias[];
};

export type ProfileTreeResponse = {
  profiles: ProfileTreeResponseProfile[];
  shared_profile_name: string;
  enabled_modules: Record<string, ProfileTreeResponseEnabledModules>;
};

export type ProfileTreeResponseDependency = {
  table_name: string;
  column_name: string;
};

export type ProfileTreeResponseEnabledModules = {
  module_ids: string[];
};

export type ProfileTreeResponseProfile = {
  name: string;
  tables: ProfileTreeResponseTable[];
};

export type ProfileTreeResponseTable = {
  id: Int64;
  name: string;
  depends_on: ProfileTreeResponseDependency[];
  row_display_columns: string[];
  table_kind: ManagedTableKind;
  global: boolean;
  profile_name: string;
  qr_input_config: TableQrInputConfig | null;
  group: ProfileTreeResponseTableGroup | null;
};

export type ProfileTreeResponseTableGroup = { Module: ModuleTableGroup } | { TemplateRootTable: string };

export type PutTableDefinitionRequestInput = {
  profile_name: string;
  table_name: string;
  remove_column_ids: Int64[];
  add_columns: ColumnDefinitionInput[];
  add_indexes: string[];
  generated_aliases: GeneratedColumnAlias[];
  expected_table_revision: Int64;
  new_table_name: string;
  replacement?: EmptyTableDefinitionInput | null;
  cascade_delete_interactions?: boolean;
  nonnegative_ledger_columns?: string[];
};

export type PutTableDefinitionResponse = {
  success: boolean;
  sql: string;
  table_revision: Int64;
  removed_column_ids: Int64[];
};

export const QrFieldKind = { Unspecified: 0, InvoiceId: 1, Amount: 2, Currency: 3, DueDate: 4, IssueDate: 5, TaxDate: 6, VariableSymbol: 7, ConstantSymbol: 8, SpecificSymbol: 9, Reference: 10, Iban: 11, Bic: 12, BeneficiaryName: 13, BeneficiaryAddress: 14, SupplierIco: 15, SupplierVatId: 16, ReceiptId: 17, Note: 18, Purpose: 19, RawPayload: 20 } as const;
export type QrFieldKind = (typeof QrFieldKind)[keyof typeof QrFieldKind];

export type RowCurrencyDefinition = {
  column: string;
  fill: proto_common.CurrencyFill;
  source_link_column: string;
  source_column: string;
};

export type SetColumnFormVisibilityRequest = {
  profile_name: string;
  table_name: string;
  column_id: Int64;
  hidden_from_forms: boolean;
  expected_table_revision: Int64;
};

export type SetColumnFormVisibilityResponse = {
  success: boolean;
  message: string;
  column_id: Int64;
  hidden_from_forms: boolean;
  table_revision: Int64;
};

export type SetColumnLedgerPostingsRequestInput = {
  profile_name: string;
  table_name: string;
  column_id: Int64;
  ledger_postings: LedgerPostingDefinitionInput[];
  expected_table_revision: Int64;
};

export type SetColumnLedgerPostingsResponse = {
  table_revision: Int64;
  reposted_rows: Int64;
};

export type SetColumnOptionAliasesRequest = {
  profile_name: string;
  table_name: string;
  column_id: Int64;
  aliases: OptionValueAlias[];
  expected_table_revision: Int64;
};

export type SetColumnOptionAliasesResponse = {
  success: boolean;
  message: string;
  column_id: Int64;
  aliases: OptionValueAlias[];
  table_revision: Int64;
};

export type SetColumnPresentationRequest = {
  profile_name: string;
  table_name: string;
  columns: ColumnPresentation[];
  expected_table_revision: Int64;
};

export type SetColumnPresentationResponse = {
  success: boolean;
  message: string;
  columns: ColumnPresentation[];
  table_revision: Int64;
};

export type SetColumnRequiredRequest = {
  profile_name: string;
  table_name: string;
  column_id: Int64;
  required: boolean;
  expected_table_revision: Int64;
};

export type SetColumnRequiredResponse = {
  success: boolean;
  column_id: Int64;
  required: boolean;
  table_revision: Int64;
};

export type SetColumnUniqueRequest = {
  profile_name: string;
  table_name: string;
  column_id: Int64;
  unique: boolean;
  expected_table_revision: Int64;
};

export type SetColumnUniqueResponse = {
  success: boolean;
  column_id: Int64;
  unique: boolean;
  table_revision: Int64;
};

export type SetRowDisplayColumnsRequest = {
  profile_name: string;
  table_name: string;
  row_display_columns: string[];
  expected_table_revision: Int64;
};

export type SetRowDisplayColumnsResponse = {
  success: boolean;
  row_display_columns: string[];
  table_revision: Int64;
};

export type SetTableIndexesRequest = {
  profile_name: string;
  table_name: string;
  indexes: string[];
  expected_table_revision: Int64;
};

export type SetTableIndexesResponse = {
  success: boolean;
  indexes: string[];
  table_revision: Int64;
};

export type SetTableUniqueGroupsRequest = {
  profile_name: string;
  table_name: string;
  unique_groups: UniqueGroup[];
  expected_table_revision: Int64;
};

export type SetTableUniqueGroupsResponse = {
  success: boolean;
  unique_groups: UniqueGroup[];
  table_revision: Int64;
};

export type TableDefinitionResponse = {
  success: boolean;
  sql: string;
};

export type TableQrFieldMapping = {
  qr_field: QrFieldKind;
  column_name: string;
};

export type TableQrInputConfig = {
  enabled: boolean;
  field_mappings: TableQrFieldMapping[];
};

export type UniqueGroup = {
  columns: string[];
};
