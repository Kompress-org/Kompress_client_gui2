import { recordViews } from "@/records/protection/window";
import { invoke, type AuthSession, type LoginReply } from "@/shared/api/transport";

export const authApi = {
  login: (username: string, password: string, remember = false, deviceLabel = "Desktop") =>
    invoke<LoginReply>("login", { username, password, remember, deviceLabel }),
  register: (p: { username: string; email: string; password: string; confirmation: string; timezone: string; phoneCountry: string }) =>
    invoke<AuthSession>("register", {
      username: p.username, email: p.email, password: p.password, confirmation: p.confirmation, timezone: p.timezone, phoneCountry: p.phoneCountry,
    }),
  logout: async () => { await recordViews.leaveAll(); return invoke<void>("logout"); },
  changePassword: (current: string, replacement: string, confirmation: string) =>
    invoke<void>("change_password", { current, replacement, confirmation }),
  restoreSession: (refresh = false) => invoke<AuthSession | null>("restore_session", { refresh }),
  getAuthorization: () => invoke<any>("get_authorization"),

  listRoles: () => invoke<any>("list_roles"),
  listUsers: () => invoke<any>("list_users"),
  listGrants: (role: string) => invoke<any>("list_grants", { role }),
  createRole: (name: string, parent: string, access: string) => invoke<any>("create_role", { name, parent, access }),
  removeRole: (name: string) => invoke<any>("remove_role", { name }),
  assignUserRole: (username: string, role: string) => invoke<any>("assign_user_role", { username, role }),
  resetUserPassword: (username: string, password: string, confirmation: string) =>
    invoke<any>("reset_user_password", { username, password, confirmation }),
  revokeUserSessions: (username: string) => invoke<any>("revoke_user_sessions", { username }),
  toggleGrant: (object: string, action: string) => invoke<any>("toggle_grant", { object, action }),
  toggleGrantForRole: (role: string, object: string, action: string) => invoke<any>("toggle_grant_for_role", { role, object, action }),
  applyGrantShortcut: (role: string, shortcut: string) => invoke<any>("apply_grant_shortcut", { role, shortcut }),
  applyGrantChanges: (role: string, changes: { object: string; level: string; export: boolean; import: boolean }[]) =>
    invoke<any>("apply_grant_changes", { role, changes }),
};
