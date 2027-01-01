// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type ChildCount = { count: Int64 } | { error: string };

export type NavigatedRecord = {
  resolved_id: string;
  navigation_mode: string;
} & proto_tables_data.GetTableDataResponse;

export type SaveOperation = {
  id: string;
  created_at: string;
};
