// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type ReindexResponse = {
  row_count: number;
  affected_tables: number;
};

export type SearchResponse = {
  hits: SearchResponseHit[];
};

export type SearchResponseHit = {
  id: Int64;
  score: number;
  content_json: string;
  table_name: string;
  row_display_values: string[];
  row_display_columns: string[];
  position: Int64 | null;
  value_overrides: proto_tables_data.ValueOverride[];
};
