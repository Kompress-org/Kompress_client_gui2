import { explainRefusal } from "@/records/protection/questions";
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { useAuth } from "@/auth/store";
import { advanceGeneration, beginRequest, currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { ConnectionErrorCode, createOutageMonitor, grpcErrorCode, isReadCommand, retryReadCommand } from "@/connection_management/recovery";

export type RecordId = string | number;
export const wireRecordId = (id: RecordId) => String(id);

export type AuthSession = {
  user_id: string;
  role: string;
  username: string;
  permissions_len: number;
  timezone: string;
  phone_country: string;
  server_id: string;
  requires_security_setup: boolean;
};

export type LoginReply = { kind: "authenticated"; session: AuthSession } | { kind: "second_factor" };
export const authRecoveryEvent = "kompress:auth-recovery";
export type AuthRecoveryReason = "unauthenticated" | "endpoint-changed" | "signed-out";
export type ConnectionHealth = { state: "signed_out" } | { state: "active"; failure: string | null; requires_security_setup: boolean };
export type AuthRecoveryDetail = { reason: AuthRecoveryReason; session?: AuthSession | null };

export type Actor = "you" | "accounting_administrator" | "profile_administrator" | "administrator";
export type SetupStep = "accounting_dates" | "year_closing_module" | "enable_module";
export type Availability =
  | { state: "ready" }
  | { state: "needs_setup"; step: SetupStep; by: Actor }
  | { state: "no_access"; ask: Actor };

const recoveryExcludedCommands = new Set([
  "login", "ssh_login", "ssh_register_key", "ssh_remove_key", "register",
  "restore_session", "recover_session", "complete_second_factor", "cancel_second_factor",
  "totp_begin", "totp_confirm", "totp_disable", "totp_regenerate", "totp_recover_codes",
  "save_security_settings", "verify_sensitive_action", "ssh_verify", "change_password",
]);

let unauthenticatedRecovery: Promise<AuthSession | null> | null = null;
let unauthenticatedRecoveryGeneration = -1;

export const connectionOutage = createOutageMonitor({
  probe: () => tauriInvoke<AuthSession | null>("reconnect_session").then(Boolean),
  isActive: () => useAuth.getState().authenticated && !isSwitching(),
});

function isUnauthenticated(error: unknown): boolean {
  return grpcErrorCode(error) === ConnectionErrorCode.Unauthenticated;
}

function requestAuthRecovery(detail: AuthRecoveryDetail) {
  window.dispatchEvent(new CustomEvent<AuthRecoveryDetail>(authRecoveryEvent, { detail }));
}

function checkConnection(generation: number) {
  if (!isCurrentGeneration(generation)) throw new Error("Response belongs to a previous connection");
}

async function invokeCurrent<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const request = beginRequest();
  try {
    const result = await tauriInvoke<T>(command, args);
    request.check();
    return result;
  } catch (error) {
    request.check();
    if (grpcErrorCode(error) === ConnectionErrorCode.Unavailable) connectionOutage.report();
    throw error;
  } finally {
    request.finish();
  }
}

function recoverAfterUnauthenticated(): Promise<AuthSession | null> {
  const generation = currentGeneration();
  if (unauthenticatedRecovery && unauthenticatedRecoveryGeneration === generation) return unauthenticatedRecovery;
  unauthenticatedRecoveryGeneration = generation;
  const recovery = retryReadCommand("recover_session", () => invokeCurrent<AuthSession | null>("recover_session"), {
    checkCurrent: () => checkConnection(generation),
  })
    .then((session) => {
      if (!isCurrentGeneration(generation)) return null;
      requestAuthRecovery({ reason: "unauthenticated", session });
      return session;
    })
    .catch((error) => {
      if (isCurrentGeneration(generation) && !isSwitching()) requestAuthRecovery({ reason: "unauthenticated", session: null });
      throw error;
    })
    .finally(() => {
      if (unauthenticatedRecovery === recovery) unauthenticatedRecovery = null;
    });
  unauthenticatedRecovery = recovery;
  return recovery;
}

export async function invoke<T>(command: string, args?: Record<string, unknown>, protection: "explain" | "editor" = "explain"): Promise<T> {
  // Signing back in to resume keeps the waiting reads alive; a different user reloads the app.
  const resuming = connectionOutage.signInRequired() && command !== "logout";
  if (["login", "ssh_login", "logout", "register"].includes(command) && !resuming) advanceGeneration();
  const generation = currentGeneration();
  const execute = () => invokeCurrent<T>(command, args);
  const holds = isReadCommand(command) && !recoveryExcludedCommands.has(command) && command !== "security_settings";
  return retryReadCommand(command, async () => {
    try {
      return await execute();
    } catch (error) {
      if (protection === "explain") explainRefusal(error);
      if (isUnauthenticated(error) && !recoveryExcludedCommands.has(command)) {
        const recovery = recoverAfterUnauthenticated().catch(() => null);
        if (isReadCommand(command)) {
          const session = await recovery;
          checkConnection(generation);
          if (session) return execute();
        }
      }
      // Writes fail straight away so an outage never leaves a save hanging: the outcome
      // may be unknown, so the user decides when to redo it.
      throw error;
    }
  }, {
    checkCurrent: () => checkConnection(generation),
    hold: holds ? { active: connectionOutage.signInRequired, wait: connectionOutage.holdWhileSigningIn } : undefined,
  });
}

export function notifyEndpointChanged() {
  requestAuthRecovery({ reason: "endpoint-changed" });
}
