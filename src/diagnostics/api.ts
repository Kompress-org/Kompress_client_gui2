import { invoke } from "@/shared/api/transport";
import { applyKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import type { Int64 } from "@/shared/utils/int64";
import type { SettingsPatch, SettingsResponse } from "@/diagnostics/settings/config";

export type PgBackRestSettings = { enabled: boolean; repository_path: string; stanza: string; retention_full: number };
export type ResolvedTheme = { name: string; variables: Record<string, string>; dark: boolean };

export type InternalError = {
  reference_id: string;
  user_id: string;
  username: string;
  grpc_method: string;
  detail: string;
  occurred_at: string;
};

export type ListInternalErrorsRequest = {
  reference_id: string;
  user_id: string;
  username: string;
  grpc_method: string;
  occurred_from: string | null;
  occurred_to: string | null;
  sort: number;
  descending: boolean;
  limit: number;
  offset: Int64;
};

export type ListInternalErrorsResponse = { errors: InternalError[]; total_count: Int64 };

export const diagnosticsApi = {
  listInternalErrors: (payload: ListInternalErrorsRequest) => invoke<ListInternalErrorsResponse>("list_internal_errors", { payload }),
  getInternalError: (referenceId: string) => invoke<InternalError>("get_internal_error", { referenceId }),

  getServerHealth: () => invoke<any>("get_server_health"),
  startBackup: (backupType: "full" | "diff" | "incr") => invoke<any>("start_backup", { backupType }),
  startBackupCheck: () => invoke<any>("start_backup_check"),
  disablePgBackRest: () => invoke<PgBackRestSettings>("disable_pgbackrest"),
  startPgBackRestSetup: (settings: PgBackRestSettings) => invoke<any>("start_pgbackrest_setup", {
    repositoryPath: settings.repository_path, stanza: settings.stanza, retentionFull: settings.retention_full,
  }),
  startDatabaseDump: () => invoke<any>("start_database_dump"),
  getBackupOperation: (operationId: string) => invoke<any>("get_backup_operation", { operationId }),
  listServerDatabases: () => invoke<any>("list_server_databases"),
  createServerDatabase: (databaseName: string) => invoke<any>("create_server_database", { databaseName }),
  runServerDatabaseMigrations: (databaseName: string) => invoke<any>("run_server_database_migrations", { databaseName }),
  listServerDatabaseDumps: () => invoke<any[]>("list_server_database_dumps"),
  copyLocalDumpToServerDirectory: (path: string) => invoke<{ file_name: string; size_bytes: number }>("copy_local_dump_to_server_directory", { path }),
  restoreServerDatabase: (databaseName: string, dumpFileName: string) => invoke<any>("restore_server_database", { databaseName, dumpFileName }),

  getSettings: () => invoke<SettingsResponse>("get_settings").then(applyKeybindingSettings),
  saveSettings: async (patch: SettingsPatch) => {
    await invoke<{ saved: boolean }>("save_settings", { patch });
    return applyKeybindingSettings(await invoke<SettingsResponse>("get_settings"));
  },
  listThemes: () => invoke<string[]>("list_themes"),
  resolveTheme: (name: string) => invoke<ResolvedTheme>("resolve_theme", { name }),
};
