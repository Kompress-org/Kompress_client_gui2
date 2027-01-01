// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as desktop_record_review from "../desktop/record_review.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type Action = "refresh" | "reset_override" | "refresh_replace_override" | "keep_as_manual";

export type CopiedField = {
  column: string;
  field_type: proto_tables_data.RecordFieldKindName;
  source_table: string;
  source_id: Int64;
  source_revision: Int64;
  latest_revision: Int64;
  source_entry_id: Int64 | null;
  latest_entry_id: Int64 | null;
  copied: proto_common.CellValueKind | null;
  manual: proto_common.CellValueKind | null;
  latest: proto_common.CellValueKind | null;
  after: proto_common.CellValueKind | null;
  overridable: boolean;
};

export type CopiedFields = {
  fields: CopiedField[];
  preview_token: string;
  changes: desktop_record_review.ValueChange[];
  ledgers: desktop_record_review.RecordChange[];
};

export type Selection = {
  column: string;
  action: Action;
};
