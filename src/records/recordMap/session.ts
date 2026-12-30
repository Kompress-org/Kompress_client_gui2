import { readGraph, type Scope, type Reader, type Snapshot, type BranchPlan } from "./readGraph";

type Job = {
  scope: Scope;
  plan: BranchPlan;
  signal: AbortSignal;
  resolve: (value: Snapshot) => void;
  reject: (error: unknown) => void;
};

/** At most one read in flight and one replacement job. An IPC already dispatched cannot be cancelled. */
export class MapSession {
  private running = false;
  private pending?: Job;
  private metadata = new Map<string, unknown>();
  private values = new Map<string, unknown>();
  private scope?: Scope;

  constructor(private readonly io: Reader) {}

  load(scope: Scope, plan: BranchPlan, signal: AbortSignal) {
    if (scope !== this.scope) {
      this.values.clear();
      this.scope = scope;
    }
    return new Promise<Snapshot>((resolve, reject) => {
      this.pending?.reject(new DOMException("Superseded", "AbortError"));
      this.pending = { scope, plan, signal, resolve, reject };
      void this.drain();
    });
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    while (this.pending) {
      const { signal, scope, plan, resolve, reject } = this.pending;
      this.pending = undefined;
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
        const result = await readGraph(scope, plan, {
          catalog: (...args) => cached("catalog", args, () => this.io.catalog(...args)),
          columns: (...args) => cached("columns", args, () => this.io.columns(...args)),
          row: (...args) => cached("row", args, () => this.io.row(...args)),
          children: (...args) => cached("children", args, () => this.io.children(...args)),
          copies: (...args) => cached("copies", args, () => this.io.copies(...args)),
        }, signal);
        signal.throwIfAborted();
        // Carry over only the queries used by this exact snapshot, never a previous contributor page.
        this.metadata = metadata;
        this.values = values;
        resolve(result);
      } catch (error) {
        reject(error);
      }
    }
    this.running = false;
  }
}
