import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import type { RecordStatus } from "../lib/lifecycle.ts";
import type { Intent, ProtectedRecord } from "./model.ts";

export type Prompt = {
  record: ProtectedRecord;
  intent: Intent;
  signal?: AbortSignal;
  refused?: boolean;
  explainOnly?: boolean;
};
export type Answer = { record: ProtectedRecord; before: RecordStatus; status: RecordStatus };
export type Question = Prompt & { finish: (answer: Answer | null) => void };
let show: ((question: Question) => void) | undefined;

export function listenForProtection(handler: (question: Question) => void) {
  show = handler;
  return () => { show = undefined; };
}

export function askProtection(prompt: Prompt): Promise<Answer | null> {
  return new Promise(resolve => {
    if (!show) resolve(null);
    else show({ ...prompt, finish: resolve });
  });
}

// Module operations can explain a refusal but must never repeat an import or a script.
export function explainRefusal(command: string, error: unknown) {
  if (command === "update_record" || command === "create_record" || command === "delete_record") return;
  const refusal = parseRecordCommandError(error);
  if (refusal?.kind === "record-protected" && refusal.record) {
    void askProtection({ record: refusal.record, intent: { kind: "update", columns: [] }, explainOnly: true });
  }
}
