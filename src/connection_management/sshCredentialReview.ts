import type { Connection, SshTunnelAuthKind } from "./api";
import { isSshEndpoint } from "./errors.ts";

export function connectionRemovalReview(target: Connection, connections: Connection[] | undefined) {
  const current = !!connections?.some(item => !item.managed && item.id === target.id && item.server_id === target.server_id
    && item.name === target.name && item.endpoint === target.endpoint);
  return { current, ssh: isSshEndpoint(target.endpoint) };
}

export type CredentialChange = "clear" | "replace" | null;
export type ConnectionSave = "test" | "offline" | "retry";

export function credentialChange(kind: SshTunnelAuthKind, clear: boolean, hasKey: boolean, hasPassword: boolean): CredentialChange {
  if (kind === "auto" && clear) return "clear";
  if ((kind === "private_key" && hasKey) || (kind === "password" && hasPassword)) return "replace";
  return null;
}

// Rolling back an edit only restores connection metadata. Removing a new
// connection also clears tunnel auth, so it needs a fresh review before retry.
export function remainingCredentialChange(change: CredentialChange, newConnection: boolean): CredentialChange {
  return newConnection ? change : null;
}

export async function reviewSshChange(
  change: CredentialChange,
  operation: ConnectionSave,
  newConnection: boolean,
  readStoredKind: () => Promise<SshTunnelAuthKind>,
  confirm: (risk: "clear" | "replace" | "rollback") => Promise<boolean>,
): Promise<boolean> {
  // Native remove_connection clears the tunnel credentials on a failed first test.
  const risk = change ?? (newConnection && operation !== "offline" ? "rollback" : null);
  if (!risk || await readStoredKind() === "auto") return true;
  return confirm(risk);
}
