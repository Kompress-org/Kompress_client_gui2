// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as common_script_operations from "../common/script_operations.ts";

export type BooleanLedgerOperator = "any" | "all";

export type ChildReferenceInfo = {
  profile: string;
  table: string;
  link_column: string;
};

export type ColumnCarryRule = {
  rule: "copy";
  source_column: string | null;
} | {
  rule: "increment";
  source_column: string | null;
} | { rule: "sticky" } | { rule: "today" } | { rule: "clear" };

export type ColumnInfo = {
  name: string;
  declared_type: string;
  storage_type: string | null;
  origin: FieldOriginKind;
  filter_category: FieldFilterCategory;
  editability: FieldEditability;
  link_target: string | null;
  link_mode: ColumnLinkMode | null;
  link_display_script: SourceScriptInfo | null;
  coupled_linked_columns: string[];
  linked_value: LinkedValueSource | null;
  script: ColumnScriptInfo | null;
  used_by: string[];
  child_reference: ChildReferenceInfo | null;
  unique: boolean;
  unique_with: string[][];
  rounded: boolean;
  quantity_ledger: boolean;
  boolean_ledger: BooleanLedgerOperator | null;
  ledger_sources: LedgerSourceInfo[];
  ledger_targets: LedgerTargetInfo[];
  fixed_currency: string | null;
  related_columns: string[];
  validation: ColumnValidationRules | null;
  carry: ColumnCarryRule | null;
};

export type ColumnLinkMode = "lookup" | "copied";

export type ColumnScriptInfo = {
  id: Int64;
  script: string;
  readable_formula: string;
  formula_preview: string;
  description: string;
  client_evaluable: boolean;
  overridable: boolean;
  inputs: ScriptInputKind[];
};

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

export type FieldEditability = "editable" | "auto_editable" | "read_only" | "locked";

export type FieldFilterCategory = "editable" | "links" | "formulas" | "system";

export type FieldOriginKind = "link_lookup" | "link_copied" | "linked_value" | "script_strict" | "script_overridable" | "child_reference" | "ledger" | "fx" | "read_only" | "plain";

export type LedgerSourceInfo = {
  operation: common_script_operations.LedgerEffectOperation;
  table: string;
  column: string;
  link_column: string;
  date_column?: string | null;
  source_script?: SourceScriptInfo | null;
};

export type LedgerTargetInfo = {
  operation: common_script_operations.LedgerEffectOperation;
  target_table: string;
  target_column: string;
  link_column: string;
  date_column?: string | null;
};

export type LinkedValueSource = {
  link_column: string;
  source_column: string;
  source_table: string | null;
  mode: ColumnLinkMode | null;
  overridable: boolean;
  source_script: SourceScriptInfo | null;
};

export type ScriptInputKind = {
  kind: "this_row";
  column: string;
  source_script: SourceScriptInfo | null;
  source_ledger: LedgerSourceInfo[];
} | {
  kind: "linked_column";
  link_column: string;
  target_table: string;
  column: string;
  source_script: SourceScriptInfo | null;
  source_ledger: LedgerSourceInfo[];
} | {
  kind: "related_aggregate";
  operation: common_script_operations.AggregateOperation;
  via_table: string;
  column: string | null;
} | {
  kind: "quantity_effect";
  operation: common_script_operations.LedgerEffectOperation;
  target_table: string;
  column: string;
};

export type SourceScriptInfo = {
  table: string;
  column: string;
  script: string;
  readable_formula: string;
  formula_preview: string;
  description: string;
};
