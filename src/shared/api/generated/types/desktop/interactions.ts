// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as common_interaction from "../common/interaction.ts";

export type SetTableInteractionsPayload = {
  table_revision: Int64;
};

export type TableInteractionsPayload = {
  rules: common_interaction.TableInteractionRule[];
  table_revision: Int64;
};
