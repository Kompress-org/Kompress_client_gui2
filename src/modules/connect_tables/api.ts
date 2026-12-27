import { invoke } from "@/shared/api/transport";
import type { Money } from "@/shared/utils/money";

// The JSON shapes of `connect_tables.proto`. Fields left out get their default.
export type CellValue = { kind: { Empty: object } | { Text: string } | { Boolean: boolean } | { Integer: number }
  | { Decimal: string } | { Money: Money } | { Temporal: string } | { Link: { id: number } } | null };
export type Table = { id: number; name: string; global: boolean };
export type Column = { table: Table; id: number; name: string };
export type Pair = { column: Column; value: Value };
export type Condition = { column: Column; values: string[] };
export type Match = { pairs: Pair[]; only_when: Condition[] };
export type Ask = { key: string; label: string; initial?: Value | null; suggest_next: boolean;
  suggest_from?: string; suggest_column?: Column | null };
export type Operands = { left: Value; right: Value };
export type Value = { kind: { Source: Column } | { Fixed: CellValue } | { Today: object } | { ThisRecord: object } | { Row: string } | { Ask: Ask }
  | { Multiply: Operands } | { Divide: Operands } | { First: { values: Value[] } } | { Lookup: { table: Table; find: Match[] } }
  | { Child: { via: Column; column: Column; find: Match[] } } | { Reduced: Reduced } | null; only_when?: Condition[] };
export type Reduced = { amount: Column; via: Column; column: Column; find: Match[]; label: string };
export type Remember = { table: Table; keys: Pair[]; row: Column; inputs: { ask: string; column: Column }[] };
export type Target = { key: string; label: string; table: Table; find: Match[]; remember?: Remember | null;
  reached_by?: Column | null; can_create: boolean; pairs: Pair[]; on_seal?: Pair[]; seal_date?: Column | null; suggest_last?: boolean };
export type Group = { key: string; label: string; each?: Column | null; through?: Column[]; targets: Target[]; main: string;
  link_back?: Column | null; can_leave_out: boolean };
export type Connection = { profile: string; name: string; revision: number; source: Table;
  conditions: Condition[]; groups: Group[]; year_dates: Column[]; follow?: boolean; opening?: OpeningMapping | null };

export type OpeningMapping = {
  number: Column; goods: Column; batch: Column; quantity: Column; reserved: Column; cost: Column;
  copy: Column[]; card_start_date: Column; receipt: Table; receipt_card: Column; receipt_quantity: Column;
  receipt_cost: Column; receipt_start_date: Column; year_label: Column; year_prefix: string;
};
export enum OpeningState { Unspecified, Add, Correct, Negative, Reserved, Occupied, Broken, SourceNegative, InvalidCost, MissingNumber, AverageRequired }
export type OpeningRequest = { profile: string; period: number; connection: string };
export type OpeningLine = {
  source_row: number; number: string; goods: string; batch: string; quantity: string; cost?: Money | null;
  previous_quantity: string; previous_cost?: Money | null; state: OpeningState;
};
export type OpeningReview = {
  previous_profile: string; date: string; label: string; corrections: boolean;
  lines: OpeningLine[]; left_out: number; total?: Money | null; digest: string;
};

export enum Choice { Unspecified, Link, Create, LeaveOut }
export enum RowState { Unspecified, Waiting, Linked, LeftOut }
export enum CellState { Unspecified, Same, Filled, Different, New, Shared }
export type OtherYear = { date: string; profile: string };
export type Source = { id: number; display: string; rows: number; linked: number; left_out: number; taken_by: string;
  other_year?: OtherYear | null };
export type Answer = { group: string; source_row: number; choice: Choice; main_rows: number[]; rows: Record<string, number>;
  create: string[]; inputs: Record<string, CellValue>; accepted: { target: string; row: number; column: number; after?: CellValue | null }[];
  typed?: { target: string; column: number; value: CellValue }[] };
export type ReviewRequest = { profile: string; connection: string; source: number; answers: Answer[] };
export type ReviewCell = { column: Column; state: CellState; before?: CellValue | null; after?: CellValue | null;
  before_display: string; after_display: string; accepted: boolean; missing: boolean;
  unrounded?: CellValue | null };
export type ReviewTarget = { key: string; row: number; display: string; needs_choice: boolean;
  candidates: { row: number; display: string }[]; cells: ReviewCell[] };
export type Question = { key: string; label: string; field_type: string; value?: CellValue | null; missing: boolean };
export type ReviewRow = { group: string; source_row: number; state: RowState; choice: Choice;
  source: { name: string; value?: CellValue | null }[]; targets: ReviewTarget[]; questions: Question[] };
export type Review = { rows: ReviewRow[]; complete: boolean; digest: string; display: string; other_year?: OtherYear | null };
export type Allowed = { rows: { table: Table; row: number; created: boolean }[] };

export const connectApi = {
  list: (profile: string) => invoke<{ connections: Connection[] }>("connect_list", { payload: { profile } }),
  put: (connection: Connection, previous_name = "") => invoke<Connection>("connect_put", { payload: { connection, previous_name } }),
  delete: (profile: string, name: string, revision: number) => invoke<object>("connect_delete", { payload: { profile, name, revision } }),
  previewOpening: (payload: OpeningRequest) => invoke<OpeningReview>("connect_preview_opening", { payload }),
  saveOpening: (opening: OpeningRequest, digest: string, selected: number[]) =>
    invoke<Allowed>("connect_save_opening", { payload: { opening, digest, selected } }),
  sources: (profile: string, connection: string, waiting_only: boolean, before = 0, limit = 100) =>
    invoke<{ sources: Source[]; next_before: number }>("connect_sources", { payload: { profile, connection, waiting_only, before, limit } }),
  preview: (payload: ReviewRequest) => invoke<Review>("connect_preview", { payload }),
  allow: (review: ReviewRequest, digest: string) => invoke<Allowed>("connect_allow", { payload: { review, digest } }),
  reopen: (profile: string, connection: string, group: string, source_row: number) =>
    invoke<object>("connect_reopen", { payload: { profile, connection, group, source_row } }),
};
