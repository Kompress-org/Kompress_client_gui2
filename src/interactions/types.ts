// The JSON shapes of `common::interaction`.

export type DialogTone = "info" | "warning" | "danger";

export const DIALOG_TONES: readonly DialogTone[] = ["info", "warning", "danger"];

export type TableInteractionRule = {
  name: string;
  description: string;
  enabled: boolean;
  position: number;
  only_when_changed_columns?: string[];
  condition_script: string;
  title: string;
  body: string;
  tone: DialogTone;
  focus_column?: string;
};

/** A column as rules read it: its display name, server type name, and fixed money currency. */
export type InteractionColumn = {
  name: string;
  field_type: string;
  currency?: string | null;
};

export type TriggeredWarning = {
  rule_name: string;
  title: string;
  body: string;
  tone: DialogTone;
  focus_column?: string;
};

export type EvaluateWarningsRequest = {
  rules: TableInteractionRule[];
  tableName: string;
  isNewRow: boolean;
  columns: InteractionColumn[];
  values: Record<string, string>;
  originalValues: Record<string, string>;
};

export type TableInteractionsPayload = { rules: TableInteractionRule[]; table_revision: string };
export type SetTableInteractionsPayload = { table_revision: string };

/** Whether any enabled warning rule exists on the table. */
export function hasInteractionRules(rules: readonly TableInteractionRule[]): boolean {
  return rules.some((rule) => rule.enabled);
}
