// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type CarryDestination = { kind: "this" } | {
  kind: "child";
  table: string;
  link_column: string;
} | {
  kind: "parent";
  link_column: string;
};

export type CarryRule = {
  rule: "copy";
  source: string;
} | {
  rule: "increment";
  source: string;
} | { rule: "sticky" } | { rule: "today" } | { rule: "clear" };

export type CarryRuleKind = "copy" | "increment" | "sticky" | "today" | "clear";

export type CarryRules = {
  defaults: CarryTransfer[];
  mine: MyCarryRules | null;
};

export type CarryRulesInput = {
  defaults: CarryTransfer[];
  mine?: MyCarryRules | null;
};

export type CarryTransfer = {
  destination: CarryDestination;
  fields: Record<string, CarryRule>;
};

export type MyCarryRules = {
  transfers: CarryTransfer[];
  seen_defaults: CarryTransfer[];
};
