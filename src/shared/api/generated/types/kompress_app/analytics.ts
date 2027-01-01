// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as proto_analytics from "../proto/analytics.ts";

export type Cell = { kind: "null" } | { kind: "text"; value: string } | { kind: "integer"; value: string } | { kind: "unsigned"; value: string } | { kind: "boolean"; value: boolean } | { kind: "bytes"; value: string } | { kind: "money"; value: { amount: string; currency: string } };

export type QueryResult = {
  columns: proto_analytics.AnalyticsResultColumn[];
  rows: Cell[][];
  row_count: number;
  elapsed_ms: number;
  truncated: boolean;
};
