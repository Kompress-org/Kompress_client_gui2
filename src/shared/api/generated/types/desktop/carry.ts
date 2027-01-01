// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as common_carry from "../common/carry.ts";

export type CarryDefaultChange = {
  destination: common_carry.CarryDestination;
  field: string;
} & RuleChange;

export type CarryRulesResponse = {
  rules: common_carry.CarryRules;
  effective: common_carry.CarryTransfer[];
  defaults_changed: boolean;
  table_revision: Int64;
  can_edit_defaults: boolean;
};

export type CarryScope = "everyone" | "me";

export type RuleChange = {
  kind: "added";
  rule: common_carry.CarryRule;
} | {
  kind: "removed";
  rule: common_carry.CarryRule;
} | {
  kind: "changed";
  from: common_carry.CarryRule;
  to: common_carry.CarryRule;
};

export type SavedCarryRules = {
  carry: CarryRulesResponse;
  written_table_revision: Int64 | null;
};
