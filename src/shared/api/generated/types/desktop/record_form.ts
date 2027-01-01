// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Mode = "nor" | "ins" | "sel";

export type Outcome = "consumed" | "pending" | "notHandled";

export type RecordFormField = {
  name: string;
  dataKey: string;
  dataType: string;
  scriptComputed: boolean;
  locked: boolean;
  readOnly: boolean;
};

export type RecordFormResponse = {
  outcome: Outcome;
  mode: Mode;
  field: number;
  cursor: number;
  selection: Selection | null;
  values: string[];
};

export type RecordFormSyncInput = {
  rowId: string;
  fields: RecordFormField[];
  values: string[];
  active: number;
  leftInsertAt?: number | null;
  phoneCountry: string;
};

export type Selection = {
  kind: "chars";
  anchorField: number;
  anchorCursor: number;
} | {
  kind: "lines";
  anchorField: number;
};
