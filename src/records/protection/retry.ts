import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import { sameRecord, type Intent } from "./model.ts";
import type { Answer, Prompt } from "./questions.ts";
import { protectedFor } from "./views.ts";

export type Save = { profile: string; table: string; id: string; intent: Intent };

export async function retryRefusal<T>(error: unknown, save: Save, send: () => Promise<T>,
  ask: (prompt: Prompt) => Promise<Answer | null>): Promise<T | null> {
  const refusal = parseRecordCommandError(error);
  const target = refusal?.kind === "record-protected" ? refusal.record : null;
  if (!target) throw error;
  const own = { profile: save.profile, table: save.table, id: save.id };
  const record = target.profile === "global" ? { ...target, profile: save.profile } : target;
  const intent = sameRecord(own, record) || save.intent.kind === "insert" ? save.intent : { kind: "update" as const, columns: [] };
  const answer = await ask({ record, intent, refused: true });
  if (!answer || !sameRecord(record, answer.record) || protectedFor(answer.status, intent)) {
    // Only saveWithReview has a cancelled result. A raw command must still reject.
    if (save.intent.kind !== "update") throw error;
    return null;
  }
  return send();
}
