// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type FailedImportValue = {
  column: string;
  value: string;
};

export type ImportDateFormat = "yyyy-mm-dd" | "dd-mm-yyyy" | "yy-mm-dd" | "dd-mm-yy";

export type ImportMappingInput = {
  destinationKey: string;
  sourcePosition?: number | null;
  defaultValue?: string | null;
  linkMatch?: LinkMatch | null;
};

export type ImportProblem = {
  title: string;
  calculatedCheck?: unknown;
  emptyInputs: string[];
  column: string | null;
  received: string | null;
  database: string | null;
  help: string | null;
  databaseRow: ImportRowReference | null;
  databaseSource: string | null;
  script: string;
  scriptInputs: ImportScriptInput[];
};

export type ImportProgress = {
  id: string;
  profileName: string;
  tableName: string;
  totalRows: number;
  stagedRows: number;
  insertedRows: number;
  percent: number;
  elapsedSeconds: number;
  rowsPerSecond: number | null;
  remainingSeconds: number | null;
  status: string;
  problem: ImportProblem | null;
  csvRow: number | null;
  failedData: FailedImportValue[];
};

export type ImportRowOrder = { kind: "file" } | { kind: "reversed" } | {
  kind: "sorted";
  destinationKey: string;
};

export type ImportRowReference = {
  profileName: string;
  table: string;
  rowId: string;
  label: string;
  column: string;
};

export type ImportScriptInput = {
  table: string;
  column: string;
  value: string;
  row: ImportRowReference | null;
  aggregate: string;
  aggregatedRows: number;
};

export type LinkMatch = { kind: "id" } | { kind: "display" } | { kind: "key" } | {
  kind: "column";
  column: string;
};
