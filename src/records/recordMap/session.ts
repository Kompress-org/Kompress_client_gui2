import { readGraph, type Scope, type Reader, type Snapshot, type BranchPlan } from "./readGraph";

type Job = {
  scope: Scope;
  plan: BranchPlan;
  signal: AbortSignal;
  onRoot?: (snapshot: Snapshot) => void;
  resolve: (value: Snapshot) => void;
  reject: (error: unknown) => void;
};

/** At most one read in flight and one replacement job. An IPC already dispatched cannot be cancelled. */
export class MapSession {
  private running = false;
  private active?: AbortController;
  private pending?: Job;
  private metadata = new Map<string, unknown>();
  private values = new Map<string, unknown>();
  private scope?: Scope;
  private published = false;

  constructor(private readonly io: Reader) {}

  load(scope: Scope, plan: BranchPlan, signal: AbortSignal, onRoot?: Job["onRoot"]) {
    if (signal.aborted) return Promise.reject<Snapshot>(signal.reason);
    this.active?.abort();
    if (scope !== this.scope) {
      this.values.clear();
      this.scope = scope;
      this.published = false;
    }
    return new Promise<Snapshot>((resolve, reject) => {
      this.pending?.reject(new DOMException("Superseded", "AbortError"));
      this.pending = { scope, plan, signal, onRoot, resolve, reject };
      void this.drain();
    });
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    while (this.pending) {
      const { signal: request, scope, plan, onRoot, resolve, reject } = this.pending;
      this.pending = undefined;
      const controller = new AbortController();
      this.active = controller;
      const signal = controller.signal;
      const cancel = () => controller.abort();
      if (request.aborted) cancel();
      else request.addEventListener("abort", cancel, { once: true });
      const metadata = new Map<string, unknown>();
      const values = new Map<string, unknown>();
      const cached = async <T>(command: keyof Reader, args: unknown[], fetch: () => Promise<T>): Promise<T> => {
        signal.throwIfAborted();
        const key = JSON.stringify([command, ...(command === "columns" ? args.slice(0, 3) : args)]);
        const schema = command === "catalog" || command === "columns";
        const previous = schema ? this.metadata : this.values;
        const current = schema ? metadata : values;
        const value = current.get(key) ?? previous.get(key) ?? await fetch();
        signal.throwIfAborted();
        current.set(key, value);
        return value as T;
      };
      try {
        // Only a cold view needs a preview. Replacing a populated graph with the
        // root on every expansion would discard the visible branches and focus.
        const preview = !this.published && onRoot ? (snapshot: Snapshot) => {
          signal.throwIfAborted();
          this.published = true;
          // A click before the neighbours arrive can reuse the root's reads.
          this.metadata = new Map(metadata);
          this.values = new Map(values);
          onRoot(snapshot);
        } : undefined;
        const result = await readGraph(scope, plan, {
          catalog: (...args) => cached("catalog", args, () => this.io.catalog(...args)),
          columns: (...args) => cached("columns", args, () => this.io.columns(...args)),
          row: (...args) => cached("row", args, () => this.io.row(...args)),
          children: (...args) => cached("children", args, () => this.io.children(...args)),
          copies: (...args) => cached("copies", args, () => this.io.copies(...args)),
        }, signal, preview);
        signal.throwIfAborted();
        // Carry over only the queries used by this exact snapshot, never a previous contributor page.
        this.metadata = metadata;
        this.values = values;
        this.published = true;
        resolve(result);
      } catch (error) {
        reject(error);
      } finally {
        request.removeEventListener("abort", cancel);
        this.active = undefined;
      }
    }
    this.running = false;
  }
}
