// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type AllowedValues = {
  values: string[];
  allow_empty: boolean;
  case_insensitive: boolean;
};

export type ApplyValidationSetRequest = {
  profile_name: string;
  table_name: string;
  data_key: string;
  set_name: string;
};

export type ApplyValidationSetResponse = {
  success: boolean;
  message: string;
  validation: FieldValidation | null;
};

export type CharacterConstraint = {
  kind: CharacterConstraintKind;
  exact: string | null;
  one_of: string[];
  regex: string | null;
};

export type CharacterConstraintInput = {
  kind: CharacterConstraintKind;
  exact?: string | null;
  one_of: string[];
  regex?: string | null;
};

export const CharacterConstraintKind = { Unspecified: 0, CharacterConstraintAlphabetic: 1, CharacterConstraintNumeric: 2, CharacterConstraintAlphanumeric: 3, CharacterConstraintExact: 4, CharacterConstraintOneOf: 5, CharacterConstraintRegex: 6 } as const;
export type CharacterConstraintKind = (typeof CharacterConstraintKind)[keyof typeof CharacterConstraintKind];

export type CharacterLimits = {
  min: number;
  max: number;
  warn_at: number | null;
  count_mode: CountMode;
};

export type CharacterLimitsInput = {
  min: number;
  max: number;
  warn_at?: number | null;
  count_mode: CountMode;
};

export const CountMode = { Unspecified: 0, Chars: 1, Bytes: 2, DisplayWidth: 3 } as const;
export type CountMode = (typeof CountMode)[keyof typeof CountMode];

export type DisplayMask = {
  pattern: string;
  input_char: string;
  template_char: string | null;
  storage_mode: MaskStorageMode | null;
};

export type DisplayMaskInput = {
  pattern: string;
  input_char: string;
  template_char?: string | null;
  storage_mode?: MaskStorageMode | null;
};

export type FieldValidation = {
  data_key: string;
  limits: CharacterLimits | null;
  pattern: PatternRules | null;
  allowed_values: AllowedValues | null;
  external_validation_enabled: boolean;
  mask: DisplayMask | null;
  required: boolean;
  required_by: string[];
  locked: boolean;
};

export type FieldValidationInput = {
  data_key: string;
  limits?: CharacterLimitsInput | null;
  pattern?: PatternRulesInput | null;
  allowed_values?: AllowedValues | null;
  external_validation_enabled: boolean;
  mask?: DisplayMaskInput | null;
  required: boolean;
  required_by?: string[];
  locked?: boolean;
};

export type ListValidationRulesResponse = {
  rules: ValidationRuleDefinition[];
};

export type ListValidationSetsResponse = {
  sets: ValidationSetDefinition[];
};

export const MaskStorageMode = { Raw: 0, Formatted: 1 } as const;
export type MaskStorageMode = (typeof MaskStorageMode)[keyof typeof MaskStorageMode];

export type PatternPosition = {
  kind: PatternPositionKind;
  single: number;
  start: number;
  end: number;
  positions: number[];
};

export const PatternPositionKind = { Unspecified: 0, PatternPositionSingle: 1, PatternPositionRange: 2, PatternPositionFrom: 3, PatternPositionMultiple: 4 } as const;
export type PatternPositionKind = (typeof PatternPositionKind)[keyof typeof PatternPositionKind];

export type PatternRule = {
  position: PatternPosition | null;
  constraint: CharacterConstraint | null;
};

export type PatternRuleInput = {
  position?: PatternPosition | null;
  constraint?: CharacterConstraintInput | null;
};

export type PatternRules = {
  rules: PatternRule[];
  description: string | null;
};

export type PatternRulesInput = {
  rules: PatternRuleInput[];
  description?: string | null;
};

export type TableValidationResponse = {
  fields: FieldValidation[];
};

export type UpdateFieldValidationResponse = {
  success: boolean;
  message: string;
};

export type UpsertValidationRuleRequestInput = {
  profile_name: string;
  rule?: ValidationRuleDefinitionInput | null;
};

export type UpsertValidationRuleResponse = {
  success: boolean;
  message: string;
};

export type UpsertValidationSetRequestInput = {
  profile_name: string;
  set?: ValidationSetDefinitionInput | null;
};

export type UpsertValidationSetResponse = {
  success: boolean;
  message: string;
};

export type ValidationRuleDefinition = {
  id: Int64 | null;
  name: string;
  description: string | null;
  validation: FieldValidation | null;
};

export type ValidationRuleDefinitionInput = {
  id?: Int64 | null;
  name: string;
  description?: string | null;
  validation?: FieldValidationInput | null;
};

export type ValidationSetDefinition = {
  name: string;
  description: string | null;
  rule_items: ValidationSetRuleItem[];
  resolved_validation: FieldValidation | null;
};

export type ValidationSetDefinitionInput = {
  name: string;
  description?: string | null;
  rule_items: ValidationSetRuleItemInput[];
  resolved_validation?: FieldValidationInput | null;
};

export type ValidationSetRuleItem = {
  position: number;
  name: string | null;
  description: string | null;
  source: ValidationSetRuleItemSource | null;
};

export type ValidationSetRuleItemInput = {
  position: number;
  name?: string | null;
  description?: string | null;
  source?: ValidationSetRuleItemSourceInput | null;
};

export type ValidationSetRuleItemSource = { GlobalRuleName: string } | { InlineValidation: FieldValidation } | { GlobalRuleId: Int64 };

export type ValidationSetRuleItemSourceInput = { GlobalRuleName: string } | { InlineValidation: FieldValidationInput } | { GlobalRuleId: Int64 };
