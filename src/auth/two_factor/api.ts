import { translate as uiMessage } from "@/i18n";
import { invoke, type AuthSession } from "@/shared/api/transport";

export type CodeKind = "authenticator" | "recovery";
export type Proof = { value: { AuthenticatorCode: string } | { RecoveryCode: string } };
export type FactorStatus = { enabled: boolean; recovery_codes_remaining: number; setup_available: boolean; can_replace_codes_from_recovery_session: boolean };
export type Setup = { secret: string; otpauth_uri: string; qr_png_base64: string; expires_in_seconds: number };
export enum AuthenticationMethod { Password = 1, Ssh = 2, Totp = 3 }
export enum PolicyScope { User = 0, Server = 1 }
export type AuthenticationGroup = { methods: AuthenticationMethod[] };
export type AuthenticationPolicy = { groups: AuthenticationGroup[] };
export type SessionLimits = { allow_persistent_sign_in: boolean; idle_timeout_seconds: number | null; reauthenticate_after_seconds: number | null; refresh_unused_seconds: number };
export type SecuritySettings = SessionLimits & {
  can_edit: boolean; login_policy: AuthenticationPolicy | null; sensitive_policy: AuthenticationPolicy | null;
  minimum_login_policy: AuthenticationPolicy; minimum_sensitive_policy: AuthenticationPolicy;
  effective_login_policy: AuthenticationPolicy; effective_sensitive_policy: AuthenticationPolicy;
  available_methods: AuthenticationMethod[]; verified_methods: AuthenticationMethod[];
  login_satisfied: boolean; sensitive_satisfied: boolean; server_limits: SessionLimits;
};
export const methodLabel = (method: AuthenticationMethod): string => uiMessage({
  [AuthenticationMethod.Password]: "login-password", [AuthenticationMethod.Ssh]: "ui-message-911699c76d4a", [AuthenticationMethod.Totp]: "settings-security-authenticator",
}[method]);
export const describePolicy = (policy: AuthenticationPolicy | null) => !policy ? uiMessage("ui-message-23080a666f2a") : policy.groups.length === 0 ? uiMessage("ui-message-737a8e2ba66f") : policy.groups.map(group => group.methods.map(methodLabel).join(" + ")).reduce((left, right) => uiMessage("security-policy-or", { left, right }));
export function proof(code: string, kind: CodeKind): Proof {
  return { value: kind === "recovery" ? { RecoveryCode: code.trim() } : { AuthenticatorCode: code.trim() } };
}
export const twoFactor = {
  settings: () => invoke<SecuritySettings>("security_settings"),
  saveSettings: (settings: SecuritySettings, password: string, code: string, kind: CodeKind, scope = PolicyScope.User) => invoke<SecuritySettings>("save_security_settings", { request: { policy: settings, scope, current_password: password, proof: code.trim() ? proof(code, kind) : null } }),
  revokeOtherSessions: () => invoke<void>("revoke_other_sessions"),
  verifyAction: (password: string, code: string, kind: CodeKind) => invoke<void>("verify_sensitive_action", { password, proof: code.trim() ? proof(code, kind) : null }),
  complete: (code: string, kind: CodeKind) => invoke<AuthSession>("complete_second_factor", { proof: proof(code, kind) }),
  cancel: () => invoke<void>("cancel_second_factor"),
  status: () => invoke<FactorStatus>("totp_status"),
  begin: (password: string) => invoke<Setup>("totp_begin", { password }),
  cancelSetup: () => invoke<void>("totp_cancel_setup"),
  confirm: (code: string) => invoke<{ codes: string[] }>("totp_confirm", { code: code.trim() }),
  disable: (password: string, code: string, kind: CodeKind) => invoke<FactorStatus>("totp_disable", { password, proof: code.trim() ? proof(code, kind) : null }),
  recoverCodes: (password: string) => invoke<{ codes: string[] }>("totp_recover_codes", { password }),
  regenerate: (password: string, code: string, kind: CodeKind) => invoke<{ codes: string[] }>("totp_regenerate", { password, proof: code.trim() ? proof(code, kind) : null }),
};
