import type { CommandFailure } from "./generated/commands.ts";

/** Why a command was refused, as Rust or the server names it. The text of an error never decides anything. */
export type CommandErrorReason = NonNullable<CommandFailure["reason"]>;

const text = (value: unknown) => typeof value === "string" ? value : null;

function fields(error: unknown): Record<string, unknown> | null {
  if (typeof error === "string") {
    try { return fields(JSON.parse(error)); } catch { return null; }
  }
  if (typeof error !== "object" || error === null) return null;
  const record = error as Record<string, unknown>;
  // An `Error` of the page can carry the JSON in its message.
  return "kind" in record || "message_key" in record || "i18n_key" in record || typeof record.message !== "string" ? record : fields(record.message);
}

/** What a failed command says about itself, or null for an error without that. */
export function readCommandError(error: unknown): CommandFailure | null {
  const value = fields(error);
  const key = text(value?.message_key) ?? text(value?.i18n_key);
  if (!value || (typeof value.kind !== "string" && !key)) return null;
  return {
    kind: (text(value.kind) ?? "app") as CommandFailure["kind"],
    code: typeof value.code === "number" ? value.code : null,
    reason: text(value.reason) as CommandErrorReason | null,
    message: text(value.message) ?? "",
    message_key: key,
    args: typeof value.args === "object" && value.args !== null ? value.args as Record<string, string> : null,
  };
}

/** Whether the command was refused for exactly this reason. */
export function refusedBecause(error: unknown, ...reasons: CommandErrorReason[]): boolean {
  const reason = readCommandError(error)?.reason;
  return !!reason && reasons.includes(reason);
}
