// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type Search2Response = {
  hits: Search2ResponseHit[];
  total_count: number;
};

export type Search2ResponseHit = {
  id: Int64;
  content_json: string;
  match_info: string | null;
  row_display_values: string[];
  row_display_columns: string[];
  linked_rows: Record<string, Search2ResponseLinkedRow>;
};

export type Search2ResponseLinkedRow = {
  row_display_values: string[];
};
