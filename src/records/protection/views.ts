import type { RecordStatus } from "../lib/lifecycle.ts";
import { applies, sameRecord, type Intent, type ProtectedRecord } from "./model.ts";
import type { Answer, Prompt } from "./questions.ts";

export function protectedFor(row: RecordStatus | undefined, intent: Intent) {
  return !!row && (row.unlock?.byYou === false || row.protections.some(reason => applies(reason, intent)));
}

export type View = {
  record: ProtectedRecord;
  row?: RecordStatus;
  update: (status: RecordStatus, before?: string) => void;
  refresh: () => void;
};

export class RecordViews {
  private views = new Set<View>();

  show(view: View) {
    this.views.add(view);
    return () => { this.views.delete(view); };
  }

  status(record: ProtectedRecord) {
    for (const view of this.views) {
      if (view.row && sameRecord(record, view.record)) return view.row;
    }
  }

  receive(record: ProtectedRecord, status: RecordStatus, before?: string) {
    for (const view of this.views) {
      if (sameRecord(record, view.record)) {
        view.row = status;
        view.update(status, before);
      } else if (before) view.refresh();
    }
  }

  intercept(prompt: Prompt, ask: (prompt: Prompt) => Promise<Answer | null>, resume: () => void) {
    if (!protectedFor(this.status(prompt.record), prompt.intent)) return false;
    void ask(prompt).then(answer => {
      if (!answer || prompt.signal?.aborted || !sameRecord(prompt.record, answer.record)) return;
      if (!protectedFor(answer.status, prompt.intent)) resume();
    });
    return true;
  }
}

export const recordViews = new RecordViews();
