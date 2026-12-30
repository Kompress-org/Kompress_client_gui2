import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import type { Pass } from "./model.ts";
import type { Ask, Prompt } from "./write.ts";

export type Question = Prompt & { finish: (pass: Pass | null) => void };
let show: ((question: Question) => void) | undefined;

export function listenForProtection(handler: (question: Question) => void) {
  show = handler;
  return () => { show = undefined; };
}

export const askProtection: Ask = prompt => new Promise(resolve => {
  if (!show) resolve(null);
  else show({ ...prompt, finish: resolve });
});

// Module operations and imports must never retry with an editor's confirmation.
export function explainRefusal(error: unknown) {
  const refusal = parseRecordCommandError(error);
  if (refusal?.kind === "record-protected" && refusal.record) {
    void askProtection({ record: refusal.record, kind: "update", columns: [], explainOnly: true });
  }
}
