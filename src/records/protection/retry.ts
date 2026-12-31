import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import { sameRecord, type Intent } from "./model.ts";
import type { Prompt } from "./questions.ts";
import type { RecordViews } from "./views.ts";

/** A new line has no id yet. */
export type Save = { profile: string; table: string; id?: string; intent: Intent };

/** What to ask about a save that protection refused. */
export function refusedSave(error: unknown, { profile, table, id, intent }: Save): Prompt | undefined {
  const refusal = parseRecordCommandError(error);
  if (refusal?.kind !== "record-protected" || !refusal.record) return;
  // Shared records are reviewed in the year of the save.
  const named = refusal.record.profile === "global" ? { ...refusal.record, profile } : refusal.record;
  const record = id ? { profile, table, id } : named;
  return { record, intent, refused: true, owner: sameRecord(record, named) ? undefined : named };
}

/** After the right code the same save goes again. Otherwise the refusal stands. */
export async function sendSave<T>(save: Save, send: () => Promise<T>,
  views: Pick<RecordViews, "during" | "hold">, ask: (prompt: Prompt) => Promise<boolean>): Promise<T> {
  try {
    return await views.during(send());
  } catch (error) {
    const prompt = refusedSave(error, save);
    if (!prompt) throw error;
    // No view has to show the record that was unlocked for this save.
    const release = views.hold();
    try {
      if (!await ask(prompt)) throw error;
      return await views.during(send());
    } finally { release(); }
  }
}
