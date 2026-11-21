export const ScriptEnforcement = { Strict: 0, Overridable: 1 } as const;
export type ScriptEnforcement = typeof ScriptEnforcement[keyof typeof ScriptEnforcement];

export function parseScriptEnforcement(value: unknown): ScriptEnforcement {
  if (value === ScriptEnforcement.Strict || value === ScriptEnforcement.Overridable) return value;
  throw new Error(`Invalid script enforcement: ${String(value)}`);
}
