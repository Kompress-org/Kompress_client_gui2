// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as desktop_errors from "../desktop/errors.ts";
import type * as desktop_import_contract from "../desktop/import_contract.ts";

export type FailedImportValue = {
  column: string;
  value: string;
};

export type ImportDate = {
  label: string;
  value: string;
};

export type ImportDateFormat = "yyyy-mm-dd" | "dd-mm-yyyy" | "yy-mm-dd" | "dd-mm-yy";

export type ImportDestinationColumn = {
  key: string;
  name: string;
  logicalType: string;
  currencyChoice: boolean;
  sortable: boolean;
  required: boolean;
  requiredBy: string[];
  link: boolean;
  moduleReference: boolean;
  linkTarget: string;
  linkDisplayColumns: string[];
  linkMatchColumns: string[];
  verification: boolean;
  verificationSource: string;
};

export type ImportInspection = {
  contract: desktop_import_contract.ImportContract;
  sources: ImportSourceColumn[];
  destinations: ImportDestinationColumn[];
  sourceRows: number;
};

export type ImportMappingInput = {
  destinationKey: string;
  sourcePosition?: number | null;
  defaultValue?: string | null;
  linkMatch?: LinkMatch | null;
};

export type ImportPreview = {
  columns: string[];
  rows: string[][];
  csvRows: number[];
  sourceRows: number;
  hiddenRows: number;
  rowsBeforeHidden: number;
  ignoredPositions: number[];
  emptyColumns: string[];
  missingRequired: string[];
  dates: ImportDate[];
  csv: string;
};

export type ImportProblem = {
  title: string;
  calculatedCheck?: desktop_errors.CommandError | null;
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
  status: ImportStatus;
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

export type ImportSourceColumn = {
  position: number;
  name: string;
  example: string;
};

export type ImportStatus = "running" | "succeeded" | "failed";

export type LinkMatch = { kind: "id" } | { kind: "display" } | { kind: "key" } | {
  kind: "column";
  column: string;
};
