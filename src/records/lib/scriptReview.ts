import { parseRecordCommandError } from "./recordCommandError.ts";
import { ScriptEnforcement } from "../../scripts/lib/scriptEnforcement.ts";
import type { FormTableScript } from "./scripts.ts";
import type { FormStateShape } from "./state.ts";

export type ScriptChange = { column: string; before: string; after: string; currency: string };
export type ScriptDisplay = Pick<FormStateShape, "fields" | "values">;

export function displayedStrictValues(form: ScriptDisplay, scripts: readonly FormTableScript[]) {
  const targets = new Set(scripts.filter((script) => script.clientEvaluable && script.enforcement === ScriptEnforcement.Strict)
    .map((script) => script.targetColumn));
  return Object.fromEntries(form.fields.flatMap((field, index) =>
    targets.has(field.dataKey) ? [[field.dataKey, form.values[index] ?? ""]] : [])) as Record<string, string>;
}

/** Keep approval local to this save. Rust recalculates and checks every retry before sending it. */
export async function saveReviewed<T>(
  displayed: Record<string, string>,
  write: (reviewed: Record<string, string>) => Promise<T>,
  confirm: (changes: ScriptChange[]) => Promise<boolean>,
): Promise<T | null> {
  let reviewed = { ...displayed };
  for (;;) {
    try {
      return await write(reviewed);
    } catch (error) {
      const problem = parseRecordCommandError(error);
      if (problem?.kind !== "script-review") throw error;
      const changes = problem.changes;
      if (!Array.isArray(changes) || !changes.length || changes.some((change) =>
        !change || typeof change.column !== "string" || !Object.hasOwn(reviewed, change.column)
        || typeof change.before !== "string" || typeof change.after !== "string" || typeof change.currency !== "string")) {
        throw error;
      }
      if (!await confirm(changes)) return null;
      reviewed = { ...reviewed, ...Object.fromEntries(changes.map(({ column, after }) => [column, after])) };
    }
  }
}
