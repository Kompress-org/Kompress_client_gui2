import type { RowRevision } from "./rowRevision.ts";
import type { ValueChange } from "./recordCell.ts";

// Matches kompress.tables_data.ValueState. The reason is display text only.
export const ValueState = { Ready: 0, Empty: 1, Waiting: 2, Invalid: 3 } as const;
export type FieldState = {
  state: typeof ValueState[keyof typeof ValueState];
  reason: string;
  source_table: string;
  source_id: string;
  source_column: string;
};
export type FieldStates = Record<string, FieldState>;
export type AffectedRecord = {
  table_name: string;
  id: string;
  row_revision: RowRevision;
  field_states: FieldStates;
  changes: ValueChange[];
  waiting_amounts: number;
};

export function unresolved(state: FieldState | undefined) {
  return !!state && state.state !== ValueState.Ready && state.state !== ValueState.Empty;
}

export function stateLabel(state: FieldState, tr: (key: string) => string) {
  const title = tr(state.state === ValueState.Waiting ? "calculation-waiting" : "calculation-invalid");
  const source = [state.source_table, state.source_id && state.source_id !== "0" && `#${state.source_id}`, state.source_column]
    .filter(Boolean).join(" ");
  return [title, state.reason, source].filter(Boolean).join(" · ");
}

export type StateResponse = {
  field_states?: FieldStates;
  row?: { field_states?: FieldStates };
  affected_records?: AffectedRecord[];
};

export function readFieldStates(response: StateResponse, table?: string, id?: string): FieldStates {
  return response.row?.field_states ?? response.field_states ??
    response.affected_records?.find(record => record.table_name === table && record.id === id)?.field_states ?? {};
}

export function visibleIssue(states: FieldStates | undefined, column: string, manual: boolean) {
  const state = states?.[column];
  return !manual && unresolved(state) ? state : undefined;
}
