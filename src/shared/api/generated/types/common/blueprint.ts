// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as common_carry from "../common/carry.ts";
import type * as common_interaction from "../common/interaction.ts";
import type * as common_lifecycle_policy from "../common/lifecycle_policy.ts";
import type * as common_qr_input_config from "../common/qr_input_config.ts";
import type * as common_row_currency from "../common/row_currency.ts";
import type * as common_ui_helper from "../common/ui_helper.ts";
import type * as proto_analytics from "../proto/analytics.ts";
import type * as proto_table_definition from "../proto/table_definition.ts";

export type AccountingDeclaration = {
  name_column?: string | null;
  tax_point_date_column?: string | null;
  accounting_amount_column?: string | null;
};

export type Blueprint = {
  format: string;
  version: number;
  source_profile: string;
  profile: ProfileContract;
  tables: TableDeclaration[];
  reports: ReportContract[];
  modules: string[];
  module_tables: ModuleTableCustomization[];
  version_actions?: VersionActions[];
};

export type BooleanLedger = "any" | "all";

export type ColumnDeclaration = {
  name: string;
  field_type?: string | null;
  link_mode?: proto_table_definition.LinkModeName;
  where?: Record<string, string>;
  linked_value?: LinkedValueDeclaration | null;
  required?: boolean;
  unique?: boolean;
  rounding?: "none" | "half_up";
  currency?: string | null;
  row_currency?: RowCurrencyDeclaration | null;
  quantity_ledger?: boolean;
  boolean_ledger?: BooleanLedger | null;
  ledger_postings?: LedgerPostingDeclaration[];
  accounting?: AccountingDeclaration | null;
  exchange_rate?: proto_table_definition.ExchangeRateDefinition | null;
};

export type CurrencyFillDeclaration = { kind: "manual" } | {
  kind: "default_from_source";
  source: common_row_currency.CurrencySource;
} | {
  kind: "locked_to_source";
  source: common_row_currency.CurrencySource;
};

export type LedgerPostingDeclaration = {
  link_column: string;
  target_column: string;
  date_column?: string | null;
  direction?: LedgerPostingDirection;
};

export type LedgerPostingDirection = "add" | "subtract";

export type LinkedValueDeclaration = {
  link_column: string;
  source_column: string;
  mode?: proto_table_definition.LinkModeName;
  overridable?: boolean;
};

export type ModuleColumnCustomization = {
  alias?: string | null;
  required?: boolean | null;
  hidden_from_forms?: boolean | null;
  option_aliases?: OptionAliasContract[];
};

export type ModuleTableCustomization = {
  module: string;
  table: string;
  columns?: Record<string, ModuleColumnCustomization>;
  row_display_columns?: string[] | null;
  validations?: ValidationDeclaration[];
  scripts?: ScriptDeclaration[];
};

export type OptionAliasContract = {
  canonical_value: string;
  display_alias: string;
};

export type ProfileContract = {
  description: string | null;
  is_active: boolean;
} & Record<string, unknown>;

export type ReportContract = {
  id: string;
  definition: proto_analytics.ReportDefinitionRounded;
};

export type RowCurrencyDeclaration = {
  column?: string;
  fill: CurrencyFillDeclaration;
};

export type ScriptDeclaration = {
  column: string;
  script: string;
  description?: string | null;
  display_equation?: string | null;
  enforcement?: ScriptEnforcement;
};

export type ScriptEnforcement = "strict" | "overridable";

export type TableDeclaration = {
  name: string;
  global?: boolean;
  create?: boolean;
  root_table?: string | null;
  default_currency?: string | null;
  columns: ColumnDeclaration[];
  generated_aliases?: Record<string, string>;
  indexes?: string[];
  unique_groups?: proto_table_definition.UniqueGroup[];
  row_display_columns?: string[];
  hidden_from_forms?: string[];
  option_aliases?: Record<string, OptionAliasContract[]>;
  validations?: ValidationDeclaration[];
  scripts?: ScriptDeclaration[];
  carry?: common_carry.CarryTransfer[];
  interactions?: common_interaction.TableInteractionRule[];
  lifecycle_policy?: common_lifecycle_policy.TableLifecyclePolicy;
  qr_input_config?: common_qr_input_config.TableQrInputConfig;
  ui_helper?: common_ui_helper.TableUiHelperConfig;
};

export type ValidationDeclaration = {
  column: string;
  changes?: Record<string, unknown>;
  locked?: boolean;
};

export type VersionActions = {
  table: string;
  global: boolean;
  manual: boolean;
  buttons: string[];
  script: string;
};
