// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type LedgerPosting = {
  table_name: string;
  column: string;
  target_id: Int64 | null;
  value: proto_common.CellValueKind | null;
  effective_on: string | null;
};

export type OwnerMove = {
  table_name: string;
  old_id: Int64;
  new_id: Int64;
};

export type OwnerMovePreview = {
  preview_token: string;
  refreshed_sources: RefreshedSource[];
  underlying_copies: ValueChange[];
  changes: ValueChange[];
  records: RecordChange[];
  owner: OwnerMove | null;
  hidden_records: number;
};

export type RecordChange = {
  table_name: string;
  id: Int64;
  changes: ValueChange[];
  blocked_columns: string[];
};

export type RefreshedSource = {
  column: string;
  source_id: Int64;
  before_revision: Int64;
  after_revision: Int64;
  before_entry_id: Int64 | null;
  after_entry_id: Int64 | null;
};

export type RowChange = {
  table_name: string;
  id: Int64;
  movements: LedgerPosting[];
  underlying_copies: ValueChange[];
  changes: ValueChange[];
};

export type ValueChange = {
  column: string;
  field_type: proto_tables_data.RecordFieldKindName;
  before: proto_common.CellValueKind | null;
  after: proto_common.CellValueKind | null;
  retained_manual: proto_common.CellValueKind | null;
  mode_before: ValueMode | null;
  mode_after: ValueMode | null;
};

export type ValueMode = "manual" | "calculated" | "copied";
