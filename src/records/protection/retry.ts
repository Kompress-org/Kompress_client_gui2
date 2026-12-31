import type { RecordStatus } from "../lib/lifecycle.ts";
import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import { requireRowRevision, type RowRevision } from "../lib/rowRevision.ts";
import { sameRecord, type Intent, type ProtectedRecord } from "./model.ts";
import type { Answer, Prompt } from "./questions.ts";
import { onlyLockChanged, protectedFor } from "./views.ts";

export class ConcurrentEdit extends Error {
  readonly kind = "row-stale";
  readonly i18n_key = "record-changed-after-load";
}

export type Save = {
  profile: string; table: string; id: string; revision: RowRevision; intent: Intent;
};

type Recovery = {
  baseline: (record: ProtectedRecord, revision: string) => RecordStatus | undefined;
  status: (record: ProtectedRecord) => Promise<RecordStatus>;
  ask: (prompt: Prompt) => Promise<Answer | null>;
};

export async function retryRefusal<T>(error: unknown, save: Save, send: (revision: RowRevision) => Promise<T>,
  recovery: Recovery): Promise<T | null> {
  const refusal = parseRecordCommandError(error);
  const own = { profile: save.profile, table: save.table, id: save.id };
  let target = refusal?.kind === "record-protected" ? refusal.record : null;
  const baseline = recovery.baseline(own, save.revision);
  // A full lock can advance the revision before the server reaches the lock guard.
  if (refusal?.kind === "row-stale" && baseline?.state === "open") {
    const current = await recovery.status(own).catch(() => undefined);
    if (!current || !protectedFor(current, save.intent)) throw error;
    if (!onlyLockChanged(baseline, current)) throw new ConcurrentEdit();
    target = own;
  }
  if (!target) throw error;
  const record = target.profile === "global" ? { ...target, profile: save.profile } : target;
  const same = sameRecord(own, record);
  const intent = same || save.intent.kind === "insert" ? save.intent : { kind: "update" as const, columns: [] };
  const answer = await recovery.ask({ record, intent, refused: true });
  if (!answer || !sameRecord(record, answer.record) || protectedFor(answer.status, intent)) {
    // Only saveWithReview has a cancelled result. A raw command must still reject.
    if (save.intent.kind !== "update") throw error;
    return null;
  }
  if (!same) return send(save.revision);
  if ((answer.before.revision !== save.revision && (!baseline || !onlyLockChanged(baseline, answer.before)))
    || !onlyLockChanged(answer.before, answer.status)) {
    throw new ConcurrentEdit();
  }
  try {
    return await send(requireRowRevision(answer.status.revision));
  } catch (failure) {
    if (parseRecordCommandError(failure)?.kind === "row-stale") throw new ConcurrentEdit();
    throw failure;
  }
}
