// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as proto_tables_data from "../proto/tables_data.ts";

export type Change = { kind: "resync" } | {
  kind: "row";
  table: string;
  id: string;
} | {
  kind: "table";
  table: string;
} | {
  kind: "searchIndex";
  table: string;
} | {
  kind: "dataMenu";
  table: string;
};

export type Menu = {
  revision: string;
  layout: proto_tables_data.DataMenuLayout | null;
};
