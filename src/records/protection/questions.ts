import type { RecordStatus } from "../lib/lifecycle.ts";
import type { Intent, ProtectedRecord } from "./model.ts";

export type Prompt = {
  record: ProtectedRecord;
  intent: Intent;
  signal?: AbortSignal;
  refused?: boolean;
  explainOnly?: boolean;
};
export type Answer = { record: ProtectedRecord; before: string; status: RecordStatus };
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
