import { invoke as rawInvoke } from "@tauri-apps/api/core";
import { beginRequest, beginSwitch } from "./context";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const request = beginRequest();
  try { const result = await rawInvoke<T>(command, args); request.check(); return result; }
  finally { request.finish(); }
}
export type Environment = "production" | "test" | "unspecified";
export type Connection = { id: string; name: string; endpoint: string; environment: Environment; server_id: string | null; last_connected_at: number | null; remembered_username: string | null; managed: boolean };
export type Registry = { version: number; connections: Connection[]; default_connection: string | null; startup: "default_connection" | "ask" };
export type DeviceSession = { id: string; user_id: string; device_label: string; kind: number; client_version: string; created_at_unix_seconds: number; last_activity_at_unix_seconds: number; expires_at_unix_seconds: number; current: boolean; revoked: boolean };
export const connectionsApi = {
  active: () => invoke<Connection | null>("active_connection"),
  list: () => invoke<Registry>("connections"),
  save: (connection: Connection) => invoke<void>("save_connection", { connection }),
  remove: (id: string) => invoke<void>("remove_connection", { id }),
  startup: (defaultConnection: string | null, startup: Registry["startup"]) => invoke<void>("connection_startup", { defaultConnection, startup }),
  export: () => invoke<string>("export_connections"),
  import: (document: string) => invoke<void>("import_connections", { document }),
  sessions: (userId?: string) => invoke<DeviceSession[]>("device_sessions", { userId }),
  revoke: (id: string) => invoke<void>("revoke_device_session", { id }),
  revokeAll: () => invoke<void>("revoke_all_device_sessions"),
  async select(id: string) {
    const progress = await invoke<{ status: string } | null>("get_current_import_progress");
    if (progress?.status === "running") throw new Error("Wait for the active import to finish before switching connections");
    const finish = beginSwitch();
    try {
      if (!await confirmDiscardUnsavedChanges()) { finish(); return; }
      await rawInvoke("select_connection", { id });
      window.location.hash = "#/login";
      window.location.reload();
    } catch (error) { finish(); throw error; }
  },
};
