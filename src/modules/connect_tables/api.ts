import { invoke } from "@/shared/api/transport";
import type { RowRevision } from "@/records/lib/rowRevision";
import type { Int64 } from "@/shared/utils/int64";
import type { Money } from "@/shared/utils/money";
import type { RecordWarning } from "@/shared/record-warnings/RecordWarnings";

// The JSON shapes of `connect_tables.proto`. Fields left out get their default.
// An ID of "0" is none. Ask `hasId`, the text itself is truthy.
export type CellValue = { kind: { Empty: object } | { Text: string } | { Boolean: boolean } | { Integer: Int64 }
  | { Decimal: string } | { Money: Money } | { Temporal: string } | { Link: { id: Int64 } } | null };
export type Table = { id: Int64; name: string; global: boolean };
export type Column = { table: Table; id: Int64; name: string };
export type Pair = { column: Column; value: Value };
export type Condition = { column: Column; values: string[]; filled?: boolean };
export type Match = { pairs: Pair[]; only_when: Condition[] };
export type Ask = { key: string; label: string; initial?: Value | null; suggest_next: boolean;
  suggest_from?: string; suggest_column?: Column | null };
export type Operands = { left: Value; right: Value };
export type Value = { kind: { Source: Column } | { Fixed: CellValue } | { Today: object } | { ThisRecord: object } | { SourceRecord: object } | { Row: string } | { Ask: Ask }
  | { Multiply: Operands } | { Divide: Operands } | { First: { values: Value[] } } | { Lookup: { table: Table; find: Match[] } }
  | { Child: { via: Column; column: Column; find: Match[] } } | { Share: { amount: Column; by: Column } } | { Reduced: Reduced }
  | { Remaining: Remaining } | null; only_when?: Condition[] };
export type Reduced = { amount: Column; via: Column; column: Column; find: Match[]; label: string };
export type Remaining = { amount: Column; owner: Column; item: Column; via: Column; used_item: Column; used_amount: Column };
export type Remember = { table: Table; keys: Pair[]; row: Column; inputs: { ask: string; column: Column }[] };
export type Target = { key: string; label: string; table: Table; find: Match[]; remember?: Remember | null;
  reached_by?: Column | null; can_create: boolean; pairs: Pair[]; on_seal?: Pair[]; on_issue?: Pair[]; seal_date?: Column | null; suggest_last?: boolean };
export type Group = { key: string; label: string; each?: Column | null; each_of?: Column | null; through?: Column[]; targets: Target[]; main: string;
  link_back?: Column | null; can_leave_out: boolean };
export type Connection = { profile: string; name: string; revision: Int64; source: Table;
  conditions: Condition[]; groups: Group[]; year_dates: Column[]; follow?: boolean; seal_source?: boolean; button?: Button | null };
export type Button = { label: string; done_label: string; stock?: { quantity: Column; owner: Column } | null; on_success: Pair };
// `hidden_starts` are the tables where a connection starts that the person may not see.
export type Connections = { connections: Connection[]; hidden_starts?: Table[] };

export enum Choice { Unspecified, Link, Create, LeaveOut }
export enum RowState { Unspecified, Waiting, Linked, LeftOut }
export enum CellState { Unspecified, Same, Filled, Different, New, Shared }
export type OtherYear = { date: string; profile: string };
export type LinkedRecord = { table: Table; row: Int64; display: string };
export type Source = { id: Int64; display: string; rows: number; linked: number; left_out: number; taken_by: string;
  other_year?: OtherYear | null; records: LinkedRecord[] };
export type Answer = { group: string; source_row: Int64; choice: Choice; main_rows: Int64[]; rows: Record<string, Int64>;
  create: string[]; inputs: Record<string, CellValue>; accepted: { target: string; row: Int64; column: Int64; after?: CellValue | null }[];
  typed?: { target: string; column: Int64; value: CellValue }[] };
export type ReviewRequest = { profile: string; connection: string; source: Int64; answers: Answer[]; recheck_warnings?: boolean };
export type ReviewCell = { column: Column; state: CellState; before?: CellValue | null; after?: CellValue | null;
  before_display: string; after_display: string; accepted: boolean; missing: boolean;
  unrounded?: CellValue | null };
/** `row` is "0" when a new row would be made. */
export type ReviewTarget = { key: string; row: Int64; display: string; needs_choice: boolean;
  candidates: { row: Int64; display: string }[]; cells: ReviewCell[] };
export type Question = { key: string; label: string; field_type: string; value?: CellValue | null; missing: boolean };
export type ReviewRow = { group: string; source_row: Int64; state: RowState; choice: Choice;
  source: { name: string; in_display?: boolean; value?: CellValue | null }[]; targets: ReviewTarget[]; questions: Question[] };
export type Review = { rows: ReviewRow[]; complete: boolean; digest: string; display: string; other_year?: OtherYear | null;
  warnings: RecordWarning[] };
export type Allowed = { rows: { table: Table; row: Int64; created: boolean }[] };

export enum ButtonState { Unspecified, Hidden, Blocked, Ready, Done }
export enum ButtonOutcome { Unspecified, Completed, Shortage, Mismatch }
export type ButtonRequest = { profile: string; connection: string; source: Int64; revision: RowRevision };
// Quantities are exact decimal text. `available` is the stock, or what earlier rows took when they do not match.
export type Difference = { item: Int64; display: string; required: string; available: string; missing: string };
export type ButtonResult = { outcome: ButtonOutcome; differences: Difference[] };

export const connectApi = {
  list: (profile: string) => invoke<Connections>("connect_list", { payload: { profile } }),
  // Nothing but the connections of the file is read.
  readBlueprint: (path: string) => invoke<Connection[]>("read_blueprint_connections", { path }),
  put: (connection: Connection, previous_name = "") => invoke<Connection>("connect_put", { payload: { connection, previous_name } }),
  delete: (profile: string, name: string, revision: Int64) => invoke<object>("connect_delete", { payload: { profile, name, revision } }),
  sources: (profile: string, connection: string, query: { ids: Int64[] } | { waiting_only: boolean; before?: Int64; limit: number }) =>
    invoke<{ sources: Source[]; next_before: Int64 }>("connect_sources", { payload: { profile, connection, ...query } }),
  preview: (payload: ReviewRequest) => invoke<Review>("connect_preview", { payload }),
  allow: (review: ReviewRequest, digest: string) => invoke<Allowed>("connect_allow", { payload: { review, digest } }),
  reopen: (profile: string, connection: string, group: string, source_row: Int64) =>
    invoke<object>("connect_reopen", { payload: { profile, connection, group, source_row } }),
  button: (payload: ButtonRequest) => invoke<{ state: ButtonState }>("connect_button", { payload }),
  press: (payload: ButtonRequest) => invoke<ButtonResult>("connect_press", { payload }),
};
