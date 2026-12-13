// The JSON shapes of `common::interaction` and `common::interaction_eval`.

export type InteractionTriggerEvent = "before_save" | "before_delete";
export type InteractionSaveScope = "both" | "create" | "update";
export type DialogTone = "info" | "warning" | "danger";
export type ButtonVariant = "default" | "secondary" | "outline" | "destructive";
export type ConditionCombinator = "all" | "any";
export type ConditionOperator =
  | "is_empty"
  | "is_not_empty"
  | "equals"
  | "not_equals"
  | "less_than"
  | "less_than_or_equal"
  | "greater_than"
  | "greater_than_or_equal"
  | "contains";
export type AfterSetFields = "proceed" | "stay_on_form";

export const INTERACTION_TRIGGER_EVENTS: readonly InteractionTriggerEvent[] = ["before_save", "before_delete"];
export const INTERACTION_SAVE_SCOPES: readonly InteractionSaveScope[] = ["both", "create", "update"];
export const DIALOG_TONES: readonly DialogTone[] = ["info", "warning", "danger"];
export const BUTTON_VARIANTS: readonly ButtonVariant[] = ["default", "secondary", "outline", "destructive"];
export const CONDITION_OPERATORS: readonly ConditionOperator[] = [
  "is_empty",
  "is_not_empty",
  "equals",
  "not_equals",
  "less_than",
  "less_than_or_equal",
  "greater_than",
  "greater_than_or_equal",
  "contains",
];

/** Only the emptiness checks stand alone; every other operator compares with an operand. */
export function operatorTakesOperand(operator: ConditionOperator): boolean {
  return operator !== "is_empty" && operator !== "is_not_empty";
}

export type ConditionOperand =
  | { kind: "literal"; value: string }
  | { kind: "column"; column: string };

export type ConditionClause = {
  column: string;
  operator: ConditionOperator;
  /** Present exactly when the operator takes an operand. */
  rhs?: ConditionOperand;
};

export type ConditionGroup = { combinator: ConditionCombinator; items: ConditionNode[] };

export type ConditionNode =
  | ({ kind: "leaf" } & ConditionClause)
  | ({ kind: "group" } & ConditionGroup);

export type InteractionCondition =
  | ({ kind: "simple" } & ConditionGroup)
  | { kind: "steel"; script: string };

export type FieldValueSource =
  | { kind: "literal"; value: string }
  | { kind: "column"; column: string }
  | { kind: "clear" };

export type FieldAssignment = { column: string; value: FieldValueSource };

export type ButtonContinuation =
  | { kind: "proceed" }
  | { kind: "cancel"; focus_column?: string }
  | { kind: "set_fields"; assignments: FieldAssignment[]; next: AfterSetFields }
  | { kind: "open_dialog"; dialog_id: string }
  | { kind: "steel"; script: string };

export type ButtonContinuationKind = ButtonContinuation["kind"];

export type DialogButton = {
  id: string;
  label: string;
  variant: ButtonVariant;
  continuation: ButtonContinuation;
};

export type InteractionDialog = {
  /** Unique among every dialog of the table. */
  id: string;
  /** Title and body may name columns in braces, such as `{Price}`. */
  title: string;
  body: string;
  tone: DialogTone;
  buttons: DialogButton[];
};

export type TableInteractionRule = {
  name: string;
  description: string;
  enabled: boolean;
  position: number;
  event: InteractionTriggerEvent;
  save_scope: InteractionSaveScope;
  only_when_changed_columns?: string[];
  condition: InteractionCondition;
  dialog: InteractionDialog;
  extra_dialogs?: InteractionDialog[];
};

/** A column as rules read it: its display name, the type name the server reports and a fixed money currency. */
export type InteractionColumn = {
  name: string;
  field_type: string;
  currency?: string | null;
};

export type PendingDialogChoice = { rule_name: string; dialog_id: string; button_id: string };

export type FieldValueUpdate = { column: string; value: string };

export type RenderedDialogButton = { id: string; label: string; variant: ButtonVariant };

export type RenderedDialog = {
  id: string;
  title: string;
  body: string;
  tone: DialogTone;
  buttons: RenderedDialogButton[];
};

export type InteractionStepOutcome =
  | { kind: "proceed" }
  | { kind: "cancel"; rule_name: string; focus_column?: string }
  | { kind: "apply_fields"; rule_name: string; values: FieldValueUpdate[]; next: AfterSetFields }
  | { kind: "show_dialog"; rule_name: string; dialog: RenderedDialog }
  | { kind: "block"; rule_name: string; message: string };

export type InteractionStepRequest = {
  rules: TableInteractionRule[];
  tableName: string;
  event: InteractionTriggerEvent;
  isNewRow: boolean;
  columns: InteractionColumn[];
  values: Record<string, string>;
  originalValues: Record<string, string>;
  completedRules: string[];
  choices: Record<string, string>;
  pendingChoice: PendingDialogChoice | null;
};

export type TableInteractionsPayload = { rules: TableInteractionRule[]; row_version: string };
export type SetTableInteractionsPayload = { row_version: string };

/** Every dialog of the rules: each rule's primary dialog, then its extra dialogs. */
export function ruleDialogs(rule: TableInteractionRule): InteractionDialog[] {
  return [rule.dialog, ...(rule.extra_dialogs ?? [])];
}

/** Whether any enabled rule of `rules` runs on `event`. */
export function hasInteractionRules(rules: readonly TableInteractionRule[], event: InteractionTriggerEvent): boolean {
  return rules.some((rule) => rule.enabled && rule.event === event);
}
