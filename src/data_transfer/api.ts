import { invoke } from "@/shared/api/transport";
import type { Int64 } from "@/shared/utils/int64";

export type ImportDateFormat = "yyyy-mm-dd" | "dd-mm-yyyy" | "yy-mm-dd" | "dd-mm-yy";
export type ImportRowOrder = { kind: "file" } | { kind: "reversed" } | { kind: "sorted"; destinationKey: string };
export type ImportLinkMatch = { kind: "id" } | { kind: "display" } | { kind: "key" } | { kind: "column"; column: string };
export type ImportMapping = { destinationKey: string; sourcePosition: number | null; defaultValue: string | null; linkMatch: ImportLinkMatch | null };
export type ImportSourceColumn = { position: number; name: string; example: string };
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
/** The table whose columns were read, with the revision of its import rules. Both stay with the import to its end. */
export type ImportContract = { tableId: Int64; importRevision: Int64 };
/** The same table with other fields or rules, or another table under its name. */
export type ImportContractChange = "changed" | "replaced";
export type ImportInspection = {
  contract: ImportContract;
  sources: ImportSourceColumn[];
  destinations: ImportDestinationColumn[];
  sourceRows: number;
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
  /** Every day the import writes, once per column. */
  dates: { label: string; value: string }[];
  csv: string;
};
export type ImportRowReference = { profileName: string; table: string; rowId: string; label: string; column: string };
export type ImportScriptInput = { table: string; column: string; value: string; row: ImportRowReference | null; aggregate: string; aggregatedRows: number };
type CalculatedCheck = { kind: "calculated-check"; i18n_key: string; args: Record<string, string>; message: string };
export type ImportProblem = { title: string; calculatedCheck?: CalculatedCheck; emptyInputs?: string[]; column: string | null; received: string | null; database: string | null; help: string | null; databaseRow: ImportRowReference | null; databaseSource: string | null; script: string; scriptInputs: ImportScriptInput[] };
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
  status: "running" | "succeeded" | "failed";
  problem: ImportProblem | null;
  csvRow: number | null;
  failedData: Array<{ column: string; value: string }>;
};

export const dataTransferApi = {
  readImportCsv: (path: string) => invoke<string>("read_import_csv", { path }),
  inspectImportCsv: (profileName: string, tableName: string, csvData: string) =>
    invoke<ImportInspection>("inspect_import_csv", { profileName, tableName, csvData }),
  previewImportCsv: (profileName: string, tableName: string, contract: ImportContract, csvData: string, dateFormat: ImportDateFormat, mappings: ImportMapping[], rowOrder: ImportRowOrder) =>
    invoke<ImportPreview>("preview_import_csv", { profileName, tableName, contract, csvData, dateFormat, mappings, rowOrder }),
  startImportCsv: (profileName: string, tableName: string, contract: ImportContract, csvData: string, dateFormat: ImportDateFormat, mappings: ImportMapping[], rowOrder: ImportRowOrder) =>
    invoke<ImportProgress>("start_import_csv", { profileName, tableName, contract, csvData, dateFormat, mappings, rowOrder }),
  getImportProgress: (id: string) => invoke<ImportProgress>("get_import_progress", { id }),
  getCurrentImportProgress: () => invoke<ImportProgress | null>("get_current_import_progress"),
  dismissImport: (id: string) => invoke<void>("dismiss_import", { id }),
  previewExport: (profileName: string, tableName: string, includeSystem?: boolean) =>
    invoke<any>("preview_export", { profileName, tableName, includeSystem }),
  exportCsv: (profileName: string, tableName: string, directory: string, filename: string, includeSystem?: boolean) =>
    invoke<any>("export_csv", { profileName, tableName, directory, filename, includeSystem }),
};
