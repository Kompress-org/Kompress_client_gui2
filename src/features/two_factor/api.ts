import { invoke, type AuthSession } from "@/api/tauri";

export type CodeKind = "authenticator" | "recovery";
export type Proof = { value: { AuthenticatorCode: string } | { RecoveryCode: string } };
export type FactorStatus = { enabled: boolean; recovery_codes_remaining: number; setup_available: boolean; can_replace_codes_from_recovery_session: boolean };
export type Setup = { secret: string; otpauth_uri: string; qr_png_base64: string; expires_in_seconds: number };
export type SecuritySettings = { idle_timeout_seconds: number; session_duration_seconds: number; remember_device_seconds: number; max_idle_timeout_seconds: number; max_session_duration_seconds: number; max_remember_device_seconds: number; trusted_devices: number };
export function proof(code: string, kind: CodeKind): Proof {
  return { value: kind === "recovery" ? { RecoveryCode: code.trim() } : { AuthenticatorCode: code.trim() } };
}
export const twoFactor = {
  settings: () => invoke<SecuritySettings>("security_settings"),
  saveSettings: (settings: SecuritySettings, password: string, code: string, kind: CodeKind) => invoke<SecuritySettings>("save_security_settings", { request: { idle_timeout_seconds: settings.idle_timeout_seconds, session_duration_seconds: settings.session_duration_seconds, remember_device_seconds: settings.remember_device_seconds, current_password: password, proof: code.trim() ? proof(code, kind) : null } }),
  forgetDevices: () => invoke<void>("forget_trusted_devices"),
  verifyAction: (code: string, kind: CodeKind) => invoke<void>("verify_sensitive_action", { proof: proof(code, kind) }),
  complete: (code: string, kind: CodeKind) => invoke<AuthSession>("complete_second_factor", { proof: proof(code, kind) }),
  cancel: () => invoke<void>("cancel_second_factor"),
  status: () => invoke<FactorStatus>("totp_status"),
  begin: (password: string) => invoke<Setup>("totp_begin", { password }),
  cancelSetup: () => invoke<void>("totp_cancel_setup"),
  confirm: (code: string) => invoke<{ codes: string[] }>("totp_confirm", { code: code.trim() }),
  disable: (password: string, code: string, kind: CodeKind) => invoke<FactorStatus>("totp_disable", { password, proof: proof(code, kind) }),
  recoverCodes: (password: string) => invoke<{ codes: string[] }>("totp_recover_codes", { password }),
  regenerate: (password: string, code: string, kind: CodeKind) => invoke<{ codes: string[] }>("totp_regenerate", { password, proof: proof(code, kind) }),
};
