// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as desktop_record_review from "../desktop/record_review.ts";
import type * as proto_common from "../proto/common.ts";

export type BalanceChange = {
  id: Int64;
  column: string;
  before: proto_common.CellValueKind | null;
  after: proto_common.CellValueKind | null;
  blocked: boolean;
};

export type LedgerCorrection = {
  preview_token: string;
  rows: desktop_record_review.RowChange[];
  balances: BalanceChange[];
};

export type LedgerSource = {
  source: Selection | null;
  movements: desktop_record_review.LedgerPosting[];
};

export type LedgerSources = {
  rows: LedgerSource[];
  more: boolean;
};

export type Selection = {
  table_name: string;
  id: string;
  link_column: string;
  expected_revision: string;
};
