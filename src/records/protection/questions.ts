import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import type { Intent, ProtectedRecord } from "./model.ts";

export type Prompt = {
  record: ProtectedRecord;
  intent: Intent;
  /** Another record that the refusal names. For that one the saved line is a new line. */
  owner?: ProtectedRecord;
  signal?: AbortSignal;
  refused?: boolean;
  explainOnly?: boolean;
};
/** `open`: nothing the person was asked about stands in the way any more. */
export type Question = Prompt & { finish: (open: boolean) => void };
let show: ((question: Question) => void) | undefined;

export function listenForProtection(handler: (question: Question) => void) {
  show = handler;
  return () => { show = undefined; };
}

export function askProtection(prompt: Prompt): Promise<boolean> {
  return new Promise(resolve => {
    if (!show) resolve(false);
    else show({ ...prompt, finish: resolve });
  });
}

// These ask for themselves and go again.
const saves = new Set(["create_record", "update_record", "delete_record", "record_duplicate"]);

// Module operations can explain a refusal but must never repeat an import or a script.
export function explainRefusal(command: string, error: unknown) {
  if (saves.has(command)) return;
  const refusal = parseRecordCommandError(error);
  if (refusal?.kind === "record-protected" && refusal.record) {
    void askProtection({ record: refusal.record, intent: { kind: "update", columns: [] }, explainOnly: true });
  }
}
