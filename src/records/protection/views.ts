import { RecordDelivery, restricted, type RecordStatus } from "../lib/lifecycle.ts";
import { applies, sameRecord, type Intent, type ProtectedRecord } from "./model.ts";
import type { Prompt } from "./questions.ts";

export function protectedFor(row: RecordStatus | undefined, intent: Intent) {
  return !!row && (row.unlock?.byYou === false || row.protections.some(reason => applies(reason, intent)));
}

/** Record actions need the revision that is on the screen. */
export function isStale(row: RecordStatus | undefined, revision: string) {
  if (!row?.supported || revision === "0" || row.revision === revision) return false;
  // Settlement can advance the revision before the form reloads. The delivery
  // lock still shows then, without changing the revision used to save a draft.
  return !restricted(row) || row.deliveryState === RecordDelivery.None;
}

export type View = {
  record: ProtectedRecord;
  row?: RecordStatus;
  /** Until the server answers, this can be a line of any unlocked record in its profile. */
  loading: boolean;
  update: (status: RecordStatus) => void;
  refresh: () => void;
};

export class RecordViews {
  private views = new Set<View>();
  /** The records unlocked in this window, by the id of the unlock. */
  private opened = new Map<string, ProtectedRecord>();
  private running = new Set<Promise<unknown>>();
  private held = 0;
  private scheduled = false;
  private relock: (record: ProtectedRecord, unlockId: string) => Promise<void>;

  constructor(relock: (record: ProtectedRecord, unlockId: string) => Promise<void>) {
    this.relock = relock;
  }

  show(view: View) {
    this.views.add(view);
    return () => {
      this.views.delete(view);
      this.settle();
    };
  }

  status(record: ProtectedRecord) {
    for (const view of this.views) {
      if (view.row && sameRecord(record, view.record)) return view.row;
    }
  }

  receive(record: ProtectedRecord, status: RecordStatus) {
    for (const view of this.views) {
      if (!sameRecord(record, view.record)) continue;
      view.loading = false;
      view.row = status;
      view.update(status);
    }
    this.settle();
  }

  unlocked(record: ProtectedRecord, status: RecordStatus) {
    const unlock = status.unlock;
    // The line can be deleted before the record is left, its owner stays.
    if (unlock?.byYou) this.opened.set(unlock.id, unlock.record ?? record);
    this.receive(record, status);
    // Another view can be any number of levels below the unlocked record.
    for (const view of this.views) {
      if (!sameRecord(record, view.record)) {
        view.loading = true;
        view.refresh();
      }
    }
  }

  /** Asks before a change of a record that is known to be protected. `resume` repeats the attempt. */
  intercept(prompt: Prompt, ask: (prompt: Prompt) => Promise<boolean>, resume: () => void) {
    if (!protectedFor(this.status(prompt.record), prompt.intent)) return false;
    void ask(prompt).then(open => { if (open && !prompt.signal?.aborted) resume(); });
    return true;
  }

  /** Nothing locks again before the returned function is called, except for a sign out. */
  hold() {
    this.held++;
    return () => { this.held--; this.settle(); };
  }

  /** Counts a request that has to finish first, never a question to the person. */
  async during<T>(request: Promise<T>) {
    this.running.add(request);
    try { return await request; }
    finally { this.running.delete(request); this.settle(); }
  }

  // Let React finish replacing views, then let the new record tell us who owns it.
  settle() {
    if (this.scheduled || !this.opened.size) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.running.size || this.held) return;
      for (const [id, record] of this.opened) if (!this.shows(id, record)) this.leave(id, record);
    });
  }

  private shows(id: string, record: ProtectedRecord) {
    return [...this.views].some(view => view.row?.unlock?.id === id ||
      (view.loading && (record.profile === "global" || view.record.profile === record.profile)));
  }

  /** Asks the server once. The time limit does what this cannot. */
  private leave(id: string, record: ProtectedRecord) {
    this.opened.delete(id);
    return this.lock(id, record).catch(() => {});
  }

  /** What is locked already, or gone, is no error for the server. */
  async lock(id: string, record: ProtectedRecord) {
    await Promise.allSettled(this.running);
    await this.relock(record, id);
    this.opened.delete(id);
    for (const view of this.views) if (view.row?.unlock?.id === id) view.refresh();
  }

  async leaveAll() {
    await Promise.allSettled(this.running);
    await Promise.all([...this.opened].map(([id, record]) => this.leave(id, record)));
  }
}
