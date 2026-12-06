import { invoke as rawInvoke } from "@tauri-apps/api/core";
import { beginRequest } from "./context";
import { createConnectionOpener, switchSavedConnection } from "./workflow";
import { confirmLeaveWorkspace, discardWorkspaceChanges } from "@/shared/utils/unsaved";
import { waitForWindowTheme } from "@/shared/theme/theme";
import { invoke as transportInvoke, type AuthSession } from "@/shared/api/transport";
async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const request = beginRequest();
  try { const result = await rawInvoke<T>(command, args); request.check(); return result; }
  finally { request.finish(); }
}
export type Connection = { id: string; name: string; endpoint: string; server_id: string | null; last_connected_at: string | null; remembered_username: string | null; managed: boolean };
export type Registry = { version: number; connections: Connection[]; default_connection: string | null; startup: "default_connection" | "ask" };
export type DeviceSession = { id: string; user_id: string; device_label: string; kind: number; client_version: string; created_at: string; last_activity_at: string; expires_at: string; current: boolean; revoked: boolean };
export type SshTunnelAuth =
  | { kind: "auto" }
  | { kind: "private_key"; private_key_pem: string; passphrase?: string | null }
  | { kind: "password"; password: string }
  | { kind: "agent"; socket?: string | null };
export type SshTunnelAuthKind = "auto" | "private_key" | "password" | "agent";
export type SshTunnelAuthStatus = {
  kind: SshTunnelAuthKind;
  has_passphrase: boolean;
  agent_socket: string | null;
  key_fingerprint: string | null;
};
export type ConnectReply =
  | { state: "choose" }
  | { state: "unavailable"; connection: Connection | null; message: string }
  | { state: "identity_changed"; connection: Connection; expected: string; actual: string; endpoint: string }
  | { state: "sign_in"; connection: Connection; session_error: string | null }
  | { state: "authenticated"; connection: Connection; session: AuthSession };
export const connectionsApi = {
  getEndpoint: () => transportInvoke<string>("get_endpoint"),
  setEndpoint: (endpoint: string) => transportInvoke<string>("set_endpoint", { endpoint }),
  testConnection: (endpoint: string) => transportInvoke<string>("test_connection", { endpoint }),
  connect: createConnectionOpener(() => invoke<ConnectReply>("connect_saved", { intent: "startup" })),
  retry: createConnectionOpener(() => invoke<ConnectReply>("connect_saved", { intent: "retry" })),
  test: (id: string) => invoke<void>("test_saved_connection", { id }),
  /** Passive reachability check that does not block connection switches while in flight. */
  probe: (id: string) => rawInvoke<void>("test_saved_connection", { id }),
  detectLocal: () => invoke<Connection>("detect_local_connection"),
  trustIdentity: (id: string, expected: string, actual: string, endpoint: string) => invoke<void>("trust_server_identity", { id, expected, actual, endpoint }),
  active: () => invoke<Connection | null>("active_connection"),
  list: () => invoke<Registry>("connections"),
  repairHistory: () => invoke<void>("repair_connection_history"),
  save: (connection: Connection) => invoke<void>("save_connection", { connection }),
  remove: (id: string) => invoke<void>("remove_connection", { id }),
  startup: (defaultConnection: string | null, startup: Registry["startup"]) => invoke<void>("connection_startup", { defaultConnection, startup }),
  export: () => invoke<string>("export_connections"),
  import: (document: string) => invoke<void>("import_connections", { document }),
  sshTunnelAuthStatus: (endpoint: string) => invoke<SshTunnelAuthStatus>("ssh_tunnel_auth_status", { endpoint }),
  saveSshTunnelAuth: (endpoint: string, auth: SshTunnelAuth) => invoke<SshTunnelAuthStatus>("save_ssh_tunnel_auth", { endpoint, auth }),
  clearSshTunnelAuth: (endpoint: string) => invoke<void>("clear_ssh_tunnel_auth", { endpoint }),
  trustSshHostKey: (endpoint: string, expectedFingerprint: string | null, newFingerprint: string) => invoke<void>("trust_ssh_host_key", { endpoint, expectedFingerprint, newFingerprint }),
  sessions: (userId?: string) => invoke<DeviceSession[]>("device_sessions", { userId }),
  revoke: (id: string) => invoke<void>("revoke_device_session", { id }),
  revokeAll: () => invoke<void>("revoke_all_device_sessions"),
  selectUnauthenticated: (id: string) => invoke<string>("select_connection", { id }),
  async select(id: string) {
    return switchSavedConnection({
      check: async () => {
        const progress = await invoke<{ status: string } | null>("get_current_import_progress");
        if (progress?.status === "running") throw new Error("Wait for the active import to finish before switching connections");
        await invoke<void>("test_saved_connection", { id });
      },
      confirm: confirmLeaveWorkspace,
      select: () => rawInvoke("select_connection", { id }),
      discard: discardWorkspaceChanges,
      reload: async () => { await waitForWindowTheme(); window.location.hash = "#/login"; window.location.reload(); },
    });
  },
};
