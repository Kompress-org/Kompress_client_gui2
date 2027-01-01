import { invoke as rawInvoke } from "@tauri-apps/api/core";
import { beginRequest } from "./context";
import { createConnectionOpener, switchSavedConnection } from "./workflow";
import { confirmLeaveWorkspace, discardWorkspaceChanges } from "@/shared/utils/unsaved";
import { waitForWindowTheme } from "@/shared/theme/theme";
import { call, type CommandCall, type CommandResult } from "@/shared/api/transport";
import type { CommandName } from "@/shared/api/generated/policies";
import type { Connection, Startup } from "@/shared/api/generated/types/kompress_app/connection_management_model";
import type { SshTunnelAuthInput } from "@/shared/api/generated/types/kompress_app/ssh_tunnel_auth";
export type { Connection, Registry } from "@/shared/api/generated/types/kompress_app/connection_management_model";
export type { SshTunnelAuthKind, SshTunnelAuthStatus } from "@/shared/api/generated/types/kompress_app/ssh_tunnel_auth";
export type { ConnectReply } from "@/shared/api/generated/types/desktop/connection_management";
export type { DeviceSession } from "@/shared/api/generated/types/proto/connection_management";

/** These calls belong to one connection and never start a sign-in or a retry of their own. */
async function invoke<C extends CommandName>(command: C, ...[args]: CommandCall<C>): Promise<CommandResult<C>> {
  const request = beginRequest();
  try { const result = await rawInvoke<CommandResult<C>>(command, args as Record<string, unknown> | undefined); request.check(); return result; }
  finally { request.finish(); }
}

export const connectionsApi = {
  getEndpoint: () => call("get_endpoint"),
  setEndpoint: (endpoint: string) => call("set_endpoint", { endpoint }),
  testConnection: (endpoint: string) => call("test_connection", { endpoint }),
  connect: createConnectionOpener(() => invoke("connect_saved", { intent: "startup" })),
  retry: createConnectionOpener(() => invoke("connect_saved", { intent: "retry" })),
  test: (id: string) => invoke("test_saved_connection", { id }),
  /** Passive reachability check that does not block connection switches while in flight. */
  probe: (id: string) => rawInvoke<void>("test_saved_connection", { id }),
  detectLocal: () => invoke("detect_local_connection"),
  trustIdentity: (id: string, expected: string, actual: string, endpoint: string) => invoke("trust_server_identity", { id, expected, actual, endpoint }),
  active: () => invoke("active_connection"),
  list: () => invoke("connections"),
  repairHistory: () => invoke("repair_connection_history"),
  save: (connection: Connection) => invoke("save_connection", { connection }),
  remove: (id: string) => invoke("remove_connection", { id }),
  startup: (defaultConnection: string | null, startup: Startup) => invoke("connection_startup", { defaultConnection, startup }),
  export: () => invoke("export_connections"),
  import: (document: string) => invoke("import_connections", { document }),
  sshTunnelAuthStatus: (endpoint: string) => invoke("ssh_tunnel_auth_status", { endpoint }),
  saveSshTunnelAuth: (endpoint: string, auth: SshTunnelAuthInput) => invoke("save_ssh_tunnel_auth", { endpoint, auth }),
  clearSshTunnelAuth: (endpoint: string) => invoke("clear_ssh_tunnel_auth", { endpoint }),
  trustSshHostKey: (endpoint: string, expectedFingerprint: string | null, newFingerprint: string) => invoke("trust_ssh_host_key", { endpoint, expectedFingerprint, newFingerprint }),
  sessions: (userId?: string) => invoke("device_sessions", { userId }),
  revoke: (id: string) => invoke("revoke_device_session", { id }),
  revokeAll: () => invoke("revoke_all_device_sessions"),
  selectUnauthenticated: (id: string) => invoke("select_connection", { id }),
  async select(id: string) {
    return switchSavedConnection({
      check: async () => {
        const progress = await invoke("get_current_import_progress");
        if (progress?.status === "running") throw new Error("Wait for the active import to finish before switching connections");
        await invoke("test_saved_connection", { id });
      },
      confirm: confirmLeaveWorkspace,
      select: () => rawInvoke("select_connection", { id }),
      discard: discardWorkspaceChanges,
      reload: async () => { await waitForWindowTheme(); window.location.hash = "#/login"; window.location.reload(); },
    });
  },
};
