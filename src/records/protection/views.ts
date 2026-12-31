import type { RecordStatus } from "../lib/lifecycle.ts";
import { applies, sameRecord, type Intent, type ProtectedRecord, type RecordUnlock } from "./model.ts";
import type { Answer, Prompt } from "./questions.ts";

export function protectedFor(row: RecordStatus | undefined, intent: Intent) {
  return !!row && (row.unlock?.byYou === false || row.protections.some(reason => applies(reason, intent)));
}

// The mirror writes freeze_state in its own UPDATE. A second revision would
// mean something else changed too. Column locks do not touch the row at all.
export function onlyLockChanged(from: RecordStatus, to: RecordStatus): boolean {
  if (from.revision === to.revision) return true;
  return from.retired === to.retired && BigInt(to.revision) === BigInt(from.revision) + 1n &&
    ((from.state === "open" && to.state === "locked" && !to.unlock) ||
     (from.state === "locked" && !from.unlock && to.state === "open" && to.unlock?.byYou === true));
}

export type View = {
  record: ProtectedRecord;
  row?: RecordStatus;
  revision?: string;
  baseline?: RecordStatus;
  loading?: boolean;
  update: (status: RecordStatus, before?: string) => void;
  refresh: () => void;
};

type Open = { unlock: RecordUnlock; target: ProtectedRecord };

function sameUnlock(a: RecordUnlock, b: RecordUnlock) {
  return a.locksAt === b.locksAt && a.byYou === b.byYou &&
    (a.record && b.record ? sameRecord(a.record, b.record) : a.record === b.record);
}

export class RecordViews {
  private views = new Set<View>();
  private opened = new Set<Open>();
  private closing = new Map<RecordUnlock, Promise<void>>();
  private running = new Set<Promise<unknown>>();
  private scheduled = false;
  private transitioning = 0;
  private relock: (record: ProtectedRecord) => Promise<RecordStatus>;
  private failed: (error: unknown) => void;

  constructor(relock: (record: ProtectedRecord) => Promise<RecordStatus>, failed: (error: unknown) => void) {
    this.relock = relock;
    this.failed = failed;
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

  baseline(record: ProtectedRecord, revision: string) {
    for (const view of this.views) {
      if (!sameRecord(view.record, record)) continue;
      if (view.baseline?.revision === revision) return view.baseline;
      if (view.row?.revision === revision) return view.row;
    }
  }

  receive(record: ProtectedRecord, status: RecordStatus, before?: string) {
    for (const view of this.views) {
      if (!sameRecord(record, view.record)) continue;
      const previous = view.row?.unlock;
      if (previous && (!status.unlock || !sameUnlock(previous, status.unlock))) {
        for (const entry of this.opened) {
          if (sameUnlock(previous, entry.unlock) && (sameRecord(entry.target, record) ||
            (entry.target.profile === "global" && entry.target.table === record.table && entry.target.id === record.id) ||
            (status.unlock?.record && sameRecord(entry.target, status.unlock.record)))) this.opened.delete(entry);
        }
      }
      const locked = view.row;
      const previousRevision = status.unlock?.byYou && locked && onlyLockChanged(locked, status)
        ? view.baseline && onlyLockChanged(view.baseline, locked) ? view.baseline.revision : locked.revision
        : before;
      if (view.revision === status.revision) view.baseline = status;
      view.loading = false;
      view.row = status;
      view.update(status, previousRevision);
    }
    this.settle();
  }

  unlocked(record: ProtectedRecord, status: RecordStatus, before?: string) {
    const unlock = status.unlock;
    if (unlock?.byYou) {
      const target = unlock.record ?? record;
      for (const previous of this.opened) if (sameRecord(previous.target, target)) this.opened.delete(previous);
      this.opened.add({ unlock, target });
    }
    this.receive(record, status, before);
    // Another view can be any number of levels below the unlocked record.
    for (const view of this.views) {
      if (!sameRecord(record, view.record)) {
        view.loading = true;
        view.refresh();
      }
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

  transition() {
    this.transitioning++;
    return () => { this.transitioning--; this.settle(); };
  }

  async during<T>(work: Promise<T>) {
    this.running.add(work);
    try { return await work; }
    finally { this.running.delete(work); this.settle(); }
  }

  // Let React finish replacing views, then let the new record tell us who owns it.
  settle() {
    if (this.scheduled || !this.opened.size) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.running.size || this.transitioning) return;
      for (const entry of this.opened) {
        const shown = [...this.views].some(view =>
          (view.loading && (entry.target.profile === "global" || view.record.profile === entry.target.profile)) ||
          (view.row?.unlock && sameUnlock(view.row.unlock, entry.unlock)));
        if (!shown) void this.lock(entry.unlock, entry.target);
      }
    });
  }

  lock(unlock: RecordUnlock, record: ProtectedRecord) {
    for (const [current, work] of this.closing) if (sameUnlock(current, unlock)) return work;
    const target = unlock.record ?? record;
    const work = this.finishLock(unlock, target).finally(() => this.closing.delete(unlock));
    this.closing.set(unlock, work);
    return work;
  }

  private async finishLock(unlock: RecordUnlock, target: ProtectedRecord) {
    try {
      if (this.running.size) await Promise.allSettled(this.running);
      const status = await this.relock(target);
      this.receive(target, status);
      for (const view of this.views) {
        if (view.row?.unlock && sameUnlock(view.row.unlock, unlock)) view.refresh();
      }
      for (const entry of this.opened) if (sameUnlock(entry.unlock, unlock)) this.opened.delete(entry);
    } catch (error) { this.failed(error); }
  }

  async leaveAll() {
    if (this.running.size) await Promise.allSettled(this.running);
    for (const entry of this.opened) void this.lock(entry.unlock, entry.target);
    await Promise.all(this.closing.values());
    this.opened.clear();
  }
}
