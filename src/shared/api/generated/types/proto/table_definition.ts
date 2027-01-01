// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type AccountingDefinition = {
  name_column: string;
  tax_point_date_column: string;
  accounting_amount_column: string;
};

export type CreateProfileResponse = {
  profile_id: Int64;
};

export type ExchangeRateDefinition = {
  currency_column: string;
  basis_date_column: string;
};

export type LedgerPostingDefinition = {
  link_column: string;
  target_column: string;
  date_column: string;
  direction: LedgerPostingDirection;
};

export const LedgerPostingDirection = { Add: 0, Subtract: 1 } as const;
export type LedgerPostingDirection = (typeof LedgerPostingDirection)[keyof typeof LedgerPostingDirection];

export type LinkCondition = {
  linked_column: string;
  own_column: string;
};

export type LinkModeName = "Lookup" | "Copied";

export const ModuleDataAccessDecision = { Unspecified: 0, Allow: 1, Revoke: 2 } as const;
export type ModuleDataAccessDecision = (typeof ModuleDataAccessDecision)[keyof typeof ModuleDataAccessDecision];

export type ModuleDataAccessUpdateInput = {
  requesting_module: string;
  export_id?: ModuleDataExportId | null;
  decision: ModuleDataAccessDecision;
};

export type ModuleDataExportId = {
  providing_module: string;
  name: string;
  version: number;
};

export type RowCurrencyDefinition = {
  column: string;
  fill: proto_common.CurrencyFill;
  source_link_column: string;
  source_column: string;
};

export type UniqueGroup = {
  columns: string[];
};
