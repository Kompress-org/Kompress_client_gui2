import type { FormStateShape } from "../../records/lib/state.ts";

export function carrySourceFromSavedRow(state: FormStateShape): Record<string, string> | null {
  if (!state.id) return null;
  return Object.fromEntries(state.fields.map((field, index) => [field.dataKey, state.values[index] ?? ""]));
}
