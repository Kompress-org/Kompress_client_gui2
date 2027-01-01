// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";

export type AcceptedInput = {
  target?: string;
  row?: Int64;
  column?: Int64;
  after?: proto_common.CellValueInput | null;
};

export type AllowRequestInput = {
  review?: ReviewRequestInput | null;
  digest?: string;
};

export type Allowed = {
  rows: Written[];
};

export type AnswerInput = {
  group?: string;
  source_row?: Int64;
  choice?: Choice;
  main_rows?: Int64[];
  rows?: Record<string, Int64>;
  create?: string[];
  inputs?: Record<string, proto_common.CellValueInput>;
  accepted?: AcceptedInput[];
  typed?: TypedInput[];
};

export type Ask = {
  key: string;
  label: string;
  initial: Value | null;
  suggest_next: boolean;
  suggest_from: string;
  suggest_column: Column | null;
};

export type AskInput = {
  key?: string;
  label?: string;
  initial?: ValueInput | null;
  suggest_next?: boolean;
  suggest_from?: string;
  suggest_column?: ColumnInput | null;
};

export type Button = {
  label: string;
  done_label: string;
  stock: Stock | null;
  on_success: Pair | null;
};

export type ButtonInput = {
  label?: string;
  done_label?: string;
  stock?: StockInput | null;
  on_success?: PairInput | null;
};

export const ButtonOutcome = { Unspecified: 0, Completed: 1, Shortage: 2, Mismatch: 3 } as const;
export type ButtonOutcome = (typeof ButtonOutcome)[keyof typeof ButtonOutcome];

export type ButtonRequestInput = {
  profile?: string;
  connection?: string;
  source?: Int64;
  revision?: Int64;
};

export type ButtonResult = {
  outcome: ButtonOutcome;
  differences: Difference[];
};

export const ButtonState = { Unspecified: 0, Hidden: 1, Blocked: 2, Ready: 3, Done: 4 } as const;
export type ButtonState = (typeof ButtonState)[keyof typeof ButtonState];

export type ButtonStatus = {
  state: ButtonState;
};

export type Candidate = {
  row: Int64;
  display: string;
};

export type Cell = {
  column: Column | null;
  state: CellState;
  before: proto_common.CellValue | null;
  after: proto_common.CellValue | null;
  before_display: string;
  after_display: string;
  accepted: boolean;
  missing: boolean;
  unrounded: proto_common.CellValue | null;
};

export const CellState = { Unspecified: 0, Same: 1, Filled: 2, Different: 3, New: 4, Shared: 5 } as const;
export type CellState = (typeof CellState)[keyof typeof CellState];

export type Child = {
  via: Column | null;
  column: Column | null;
  find: Match[];
};

export type ChildInput = {
  via?: ColumnInput | null;
  column?: ColumnInput | null;
  find?: MatchInput[];
};

export const Choice = { Unspecified: 0, Link: 1, Create: 2, LeaveOut: 3 } as const;
export type Choice = (typeof Choice)[keyof typeof Choice];

export type Column = {
  table: Table | null;
  id: Int64;
  name: string;
};

export type ColumnInput = {
  table?: TableInput | null;
  id?: Int64;
  name?: string;
};

export type Condition = {
  column: Column | null;
  values: string[];
  filled: boolean;
};

export type ConditionInput = {
  column?: ColumnInput | null;
  values?: string[];
  filled?: boolean;
};

export type Connection = {
  profile: string;
  name: string;
  revision: Int64;
  source: Table | null;
  conditions: Condition[];
  groups: Group[];
  year_dates: Column[];
  follow: boolean;
  seal_source: boolean;
  button: Button | null;
};

export type ConnectionInput = {
  profile?: string;
  name?: string;
  revision?: Int64;
  source?: TableInput | null;
  conditions?: ConditionInput[];
  groups?: GroupInput[];
  year_dates?: ColumnInput[];
  follow?: boolean;
  seal_source?: boolean;
  button?: ButtonInput | null;
};

export type Connections = {
  connections: Connection[];
  hidden_starts: Table[];
};

export type ConnectionsRequestInput = {
  profile?: string;
};

export type DeleteConnectionRequestInput = {
  profile?: string;
  name?: string;
  revision?: Int64;
};

export type DeleteConnectionResponse = Record<string, never>;

export type Difference = {
  item: Int64;
  display: string;
  required: string;
  available: string;
  missing: string;
};

export type Field = {
  name: string;
  value: proto_common.CellValue | null;
  in_display: boolean;
};

export type Group = {
  key: string;
  label: string;
  each: Column | null;
  targets: Target[];
  main: string;
  link_back: Column | null;
  can_leave_out: boolean;
  through: Column[];
  each_of: Column | null;
};

export type GroupInput = {
  key?: string;
  label?: string;
  each?: ColumnInput | null;
  targets?: TargetInput[];
  main?: string;
  link_back?: ColumnInput | null;
  can_leave_out?: boolean;
  through?: ColumnInput[];
  each_of?: ColumnInput | null;
};

export type LinkedRecord = {
  table: Table | null;
  row: Int64;
  display: string;
};

export type Lookup = {
  table: Table | null;
  find: Match[];
};

export type LookupInput = {
  table?: TableInput | null;
  find?: MatchInput[];
};

export type Match = {
  pairs: Pair[];
  only_when: Condition[];
};

export type MatchInput = {
  pairs?: PairInput[];
  only_when?: ConditionInput[];
};

export type Operands = {
  left: Value | null;
  right: Value | null;
};

export type OperandsInput = {
  left?: ValueInput | null;
  right?: ValueInput | null;
};

export type OtherYear = {
  date: string;
  profile: string;
};

export type Pair = {
  column: Column | null;
  value: Value | null;
  lock_empty: boolean;
};

export type PairInput = {
  column?: ColumnInput | null;
  value?: ValueInput | null;
  lock_empty?: boolean;
};

export type PutConnectionRequestInput = {
  connection?: ConnectionInput | null;
  previous_name?: string;
};

export type Question = {
  key: string;
  label: string;
  field_type: string;
  value: proto_common.CellValue | null;
  missing: boolean;
};

export type Reduced = {
  amount: Column | null;
  via: Column | null;
  column: Column | null;
  find: Match[];
  label: string;
};

export type ReducedInput = {
  amount?: ColumnInput | null;
  via?: ColumnInput | null;
  column?: ColumnInput | null;
  find?: MatchInput[];
  label?: string;
};

export type Remaining = {
  amount: Column | null;
  owner: Column | null;
  item: Column | null;
  via: Column | null;
  used_item: Column | null;
  used_amount: Column | null;
};

export type RemainingInput = {
  amount?: ColumnInput | null;
  owner?: ColumnInput | null;
  item?: ColumnInput | null;
  via?: ColumnInput | null;
  used_item?: ColumnInput | null;
  used_amount?: ColumnInput | null;
};

export type Remember = {
  table: Table | null;
  keys: Pair[];
  row: Column | null;
  inputs: RememberedInput[];
};

export type RememberInput = {
  table?: TableInput | null;
  keys?: PairInput[];
  row?: ColumnInput | null;
  inputs?: RememberedInputInput[];
};

export type RememberedInput = {
  ask: string;
  column: Column | null;
};

export type RememberedInputInput = {
  ask?: string;
  column?: ColumnInput | null;
};

export type ReopenRowRequestInput = {
  profile?: string;
  connection?: string;
  group?: string;
  source_row?: Int64;
};

export type ReopenRowResponse = Record<string, never>;

export type Review = {
  rows: ReviewRow[];
  complete: boolean;
  digest: string;
  display: string;
  other_year: OtherYear | null;
  warnings: proto_common.RecordWarning[];
};

export type ReviewRequestInput = {
  profile?: string;
  connection?: string;
  source?: Int64;
  answers?: AnswerInput[];
  recheck_warnings?: boolean;
};

export type ReviewRow = {
  group: string;
  source_row: Int64;
  state: RowState;
  choice: Choice;
  source: Field[];
  targets: ReviewTarget[];
  questions: Question[];
};

export type ReviewTarget = {
  key: string;
  row: Int64;
  display: string;
  needs_choice: boolean;
  candidates: Candidate[];
  cells: Cell[];
};

export const RowState = { Unspecified: 0, Waiting: 1, Linked: 2, LeftOut: 3 } as const;
export type RowState = (typeof RowState)[keyof typeof RowState];

export type Share = {
  amount: Column | null;
  by: Column | null;
};

export type ShareInput = {
  amount?: ColumnInput | null;
  by?: ColumnInput | null;
};

export type Source = {
  id: Int64;
  display: string;
  rows: number;
  linked: number;
  left_out: number;
  taken_by: string;
  other_year: OtherYear | null;
  records: LinkedRecord[];
};

export type Sources = {
  sources: Source[];
  next_before: Int64;
};

export type SourcesRequestInput = {
  profile?: string;
  connection?: string;
  waiting_only?: boolean;
  before?: Int64;
  limit?: number;
  ids?: Int64[];
};

export type Stock = {
  quantity: Column | null;
  owner: Column | null;
};

export type StockInput = {
  quantity?: ColumnInput | null;
  owner?: ColumnInput | null;
};

export type Table = {
  id: Int64;
  name: string;
  global: boolean;
};

export type TableInput = {
  id?: Int64;
  name?: string;
  global?: boolean;
};

export type Target = {
  key: string;
  label: string;
  table: Table | null;
  find: Match[];
  remember: Remember | null;
  reached_by: Column | null;
  can_create: boolean;
  pairs: Pair[];
  on_seal: Pair[];
  seal_date: Column | null;
  on_issue: Pair[];
  suggest_last: boolean;
};

export type TargetInput = {
  key?: string;
  label?: string;
  table?: TableInput | null;
  find?: MatchInput[];
  remember?: RememberInput | null;
  reached_by?: ColumnInput | null;
  can_create?: boolean;
  pairs?: PairInput[];
  on_seal?: PairInput[];
  seal_date?: ColumnInput | null;
  on_issue?: PairInput[];
  suggest_last?: boolean;
};

export type TypedInput = {
  target?: string;
  column?: Int64;
  value?: proto_common.CellValueInput | null;
};

export type Value = {
  only_when: Condition[];
  kind: ValueKind | null;
};

export type ValueInput = {
  only_when?: ConditionInput[];
  kind?: ValueKindInput | null;
};

export type ValueKind = { Source: Column } | { Fixed: proto_common.CellValue } | { Row: string } | { Ask: Ask } | { Multiply: Operands } | { Divide: Operands } | { First: Values } | { Lookup: Lookup } | { Child: Child } | { Reduced: Reduced } | { Today: proto_common.Empty } | { ThisRecord: proto_common.Empty } | { Share: Share } | { SourceRecord: proto_common.Empty } | { Remaining: Remaining };

export type ValueKindInput = { Source: ColumnInput } | { Fixed: proto_common.CellValueInput } | { Row: string } | { Ask: AskInput } | { Multiply: OperandsInput } | { Divide: OperandsInput } | { First: ValuesInput } | { Lookup: LookupInput } | { Child: ChildInput } | { Reduced: ReducedInput } | { Today: proto_common.Empty } | { ThisRecord: proto_common.Empty } | { Share: ShareInput } | { SourceRecord: proto_common.Empty } | { Remaining: RemainingInput };

export type Values = {
  values: Value[];
};

export type ValuesInput = {
  values?: ValueInput[];
};

export type Written = {
  table: Table | null;
  row: Int64;
  created: boolean;
};
