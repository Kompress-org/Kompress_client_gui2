// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type AuthenticationGroup = {
  methods: AuthenticationMethod[];
};

export const AuthenticationMethod = { Unspecified: 0, Password: 1, Ssh: 2, Totp: 3 } as const;
export type AuthenticationMethod = (typeof AuthenticationMethod)[keyof typeof AuthenticationMethod];

export type AuthenticationPolicy = {
  groups: AuthenticationGroup[];
};

export type AuthorizationSnapshot = {
  role: string;
  permissions: Permission[];
};

export type InternalError = {
  reference_id: string;
  user_id: string;
  username: string;
  grpc_method: string;
  detail: string;
  occurred_at: string;
};

export const InternalErrorSort = { Unspecified: 0, OccurredAt: 1, ReferenceId: 2, Username: 3, GrpcMethod: 4 } as const;
export type InternalErrorSort = (typeof InternalErrorSort)[keyof typeof InternalErrorSort];

export type ListInternalErrorsRequestInput = {
  reference_id: string;
  user_id: string;
  username: string;
  grpc_method: string;
  occurred_from?: string | null;
  occurred_to?: string | null;
  sort: InternalErrorSort;
  descending: boolean;
  limit: number;
  offset: Int64;
};

export type ListInternalErrorsResponse = {
  errors: InternalError[];
  total_count: Int64;
};

export type Permission = {
  object: string;
  action: string;
};

export type RecoveryCodes = {
  codes: string[];
};

export type Role = {
  name: string;
  kind: string;
  built_in: boolean;
  parent: string;
};

export type SecondFactorProofInput = {
  value?: SecondFactorProofValue | null;
};

export type SecondFactorProofValue = { AuthenticatorCode: string } | { RecoveryCode: string };

export const SecurityPolicyScope = { User: 0, Server: 1 } as const;
export type SecurityPolicyScope = (typeof SecurityPolicyScope)[keyof typeof SecurityPolicyScope];

export type SecuritySettings = {
  allow_persistent_sign_in: boolean;
  idle_timeout_seconds: number | null;
  reauthenticate_after_seconds: number | null;
  refresh_unused_seconds: number;
  can_edit: boolean;
  login_policy: AuthenticationPolicy | null;
  sensitive_policy: AuthenticationPolicy | null;
  minimum_login_policy: AuthenticationPolicy | null;
  minimum_sensitive_policy: AuthenticationPolicy | null;
  effective_login_policy: AuthenticationPolicy | null;
  effective_sensitive_policy: AuthenticationPolicy | null;
  available_methods: AuthenticationMethod[];
  verified_methods: AuthenticationMethod[];
  login_satisfied: boolean;
  sensitive_satisfied: boolean;
  server_limits: SessionLimits | null;
};

export type SecuritySettingsInput = {
  allow_persistent_sign_in: boolean;
  idle_timeout_seconds?: number | null;
  reauthenticate_after_seconds?: number | null;
  refresh_unused_seconds: number;
  can_edit: boolean;
  login_policy?: AuthenticationPolicy | null;
  sensitive_policy?: AuthenticationPolicy | null;
  minimum_login_policy?: AuthenticationPolicy | null;
  minimum_sensitive_policy?: AuthenticationPolicy | null;
  effective_login_policy?: AuthenticationPolicy | null;
  effective_sensitive_policy?: AuthenticationPolicy | null;
  available_methods: AuthenticationMethod[];
  verified_methods: AuthenticationMethod[];
  login_satisfied: boolean;
  sensitive_satisfied: boolean;
  server_limits?: SessionLimitsInput | null;
};

export type SessionLimits = {
  allow_persistent_sign_in: boolean;
  idle_timeout_seconds: number | null;
  reauthenticate_after_seconds: number | null;
  refresh_unused_seconds: number;
};

export type SessionLimitsInput = {
  allow_persistent_sign_in: boolean;
  idle_timeout_seconds?: number | null;
  reauthenticate_after_seconds?: number | null;
  refresh_unused_seconds: number;
};

export type SetSecuritySettingsRequestInput = {
  policy?: SecuritySettingsInput | null;
  current_password: string;
  proof?: SecondFactorProofInput | null;
  scope: SecurityPolicyScope;
};

export type TotpSetup = {
  secret: string;
  otpauth_uri: string;
  qr_png_base64: string;
  expires_in_seconds: number;
};

export type TwoFactorStatus = {
  enabled: boolean;
  recovery_codes_remaining: number;
  setup_available: boolean;
  can_replace_codes_from_recovery_session: boolean;
};

export type UserSummary = {
  id: string;
  username: string;
  email: string;
  role: string;
};
