import type { ModeChange } from "./computedScripts.ts";
import type { CopiedSelection } from "./copiedFields.ts";

export function resetFields(table: string, id: string, changes: readonly ModeChange[]) {
  if (!id) return [];
  return changes.filter(change => change.before === "manual" && change.after !== "manual")
    .map(change => `${table} #${id} · ${change.column}`);
}

export function multipleResets(fields: readonly string[]) {
  return fields.length > 1 ? fields : [];
}

export function copiedResets(selections: readonly CopiedSelection[]) {
  return multipleResets(selections.filter(item => item.action === "reset_override" || item.action === "refresh_replace_override").map(item => item.column));
}
