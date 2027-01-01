import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { useAuth } from "@/auth/store";
import { advanceGeneration, beginRequest, currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { commandPolicy, ConnectionErrorCode, createOutageMonitor, grpcErrorCode, retryReadCommand } from "@/connection_management/recovery";
import type { CommandContracts } from "./generated/commands";
import type { CommandName } from "./generated/policies";
import type { AuthResponse as AuthSession } from "./generated/types/desktop/connection_management";

export type RecordId = string | number;
export const wireRecordId = (id: RecordId) => String(id);

export type { AuthResponse as AuthSession, ConnectionHealth, LoginReply } from "./generated/types/desktop/connection_management";
export const authRecoveryEvent = "kompress:auth-recovery";
export type AuthRecoveryReason = "unauthenticated" | "endpoint-changed" | "signed-out";
export type AuthRecoveryDetail = { reason: AuthRecoveryReason; session?: AuthSession | null };

export type { Actor, Availability, SetupStep } from "./generated/types/kompress_app/availability";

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

async function invokeCurrent<T>(command: CommandName, args?: Record<string, unknown>): Promise<T> {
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

/** What the page sends with a command and gets back, as the Rust side declares it. */
export type CommandArgs<C extends CommandName> = CommandContracts[C]["args"];
export type CommandResult<C extends CommandName> = CommandContracts[C]["result"];
/** The arguments stay away for a command without any, and may stay away when all of them are optional. */
export type CommandCall<C extends CommandName> = [CommandArgs<C>] extends [undefined] ? [args?: undefined]
  : Record<string, never> extends CommandArgs<C> ? [args?: CommandArgs<C>] : [args: CommandArgs<C>];

/**
 * Runs a command with the types of its contract. Use it for everything new. Free JSON of the Rust
 * side comes back as `unknown`, so it is read before it is used.
 */
export function call<C extends CommandName>(command: C, ...[args]: CommandCall<C>): Promise<CommandResult<C>> {
  return invoke<CommandResult<C>>(command, args as Record<string, unknown> | undefined);
}

/** Runs a command whose result the caller names itself. Only its name is checked. */
export async function invoke<T>(command: CommandName, args?: Record<string, unknown>): Promise<T> {
  const { repeat, signIn } = commandPolicy(command);
  // Signing back in to resume keeps the waiting reads alive; a different user reloads the app.
  const resuming = connectionOutage.signInRequired() && command !== "logout";
  if (["login", "ssh_login", "logout", "register"].includes(command) && !resuming) advanceGeneration();
  const generation = currentGeneration();
  const execute = () => invokeCurrent<T>(command, args);
  const holds = repeat !== "never" && signIn === "renewed";
  return retryReadCommand(command, async () => {
    try {
      return await execute();
    } catch (error) {
      if (isUnauthenticated(error) && signIn !== "own") {
        const recovery = recoverAfterUnauthenticated().catch(() => null);
        if (repeat !== "never") {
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
