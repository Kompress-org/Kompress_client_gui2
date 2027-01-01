// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type DialogTone = "info" | "warning" | "danger";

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
  focus_column?: string | null;
};

export type TableInteractionRuleInput = {
  name: string;
  description?: string;
  enabled?: boolean;
  position?: number;
  only_when_changed_columns?: string[];
  condition_script: string;
  title: string;
  body?: string;
  tone?: DialogTone;
  focus_column?: string | null;
};

export type TriggeredWarning = {
  rule_name: string;
  title: string;
  body: string;
  tone: DialogTone;
  focus_column?: string | null;
};
