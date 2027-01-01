import type { ImportContract } from "@/shared/api/generated/types/desktop/import_contract";
import type { ImportDateFormat, ImportMappingInput, ImportRowOrder } from "@/shared/api/generated/types/desktop/import_workflow";
import { call, invoke } from "@/shared/api/transport";

/** A contract names the table whose columns were read and the revision of its import rules. Both stay with the import to its end. */
export type { ImportContract };
export type {
  ImportDateFormat, ImportDestinationColumn, ImportInspection, ImportPreview, ImportProgress, ImportRowOrder, ImportRowReference,
  ImportSourceColumn, LinkMatch as ImportLinkMatch,
} from "@/shared/api/generated/types/desktop/import_workflow";
export type ImportMapping = ImportMappingInput;
/** The same table with other fields or rules, or another table under its name. */
export type ImportContractChange = "changed" | "replaced";

export const dataTransferApi = {
  readImportCsv: (path: string) => call("read_import_csv", { path }),
  inspectImportCsv: (profileName: string, tableName: string, csvData: string) =>
    call("inspect_import_csv", { profileName, tableName, csvData }),
  previewImportCsv: (profileName: string, tableName: string, contract: ImportContract, csvData: string, dateFormat: ImportDateFormat, mappings: ImportMapping[], rowOrder: ImportRowOrder) =>
    call("preview_import_csv", { profileName, tableName, contract, csvData, dateFormat, mappings, rowOrder }),
  startImportCsv: (profileName: string, tableName: string, contract: ImportContract, csvData: string, dateFormat: ImportDateFormat, mappings: ImportMapping[], rowOrder: ImportRowOrder) =>
    call("start_import_csv", { profileName, tableName, contract, csvData, dateFormat, mappings, rowOrder }),
  getImportProgress: (id: string) => call("get_import_progress", { id }),
  getCurrentImportProgress: () => call("get_current_import_progress"),
  dismissImport: (id: string) => call("dismiss_import", { id }),
  previewExport: (profileName: string, tableName: string, includeSystem?: boolean) =>
    invoke<any>("preview_export", { profileName, tableName, includeSystem }),
  exportCsv: (profileName: string, tableName: string, directory: string, filename: string, includeSystem?: boolean) =>
    invoke<any>("export_csv", { profileName, tableName, directory, filename, includeSystem }),
};
