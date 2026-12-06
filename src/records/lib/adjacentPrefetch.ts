/** What the fetched rows belong to; a change in any part makes them stale. */
export type AdjacentScope = { profile: string; table: string; navigationMode: string; dataRevision: number };
/** The shown row the neighbours are fetched from. */
export type AdjacentAnchor = { id: string; position: number };
export type AdjacentDirection = -1 | 1;

type Entry<T> = { promise: Promise<T | undefined>; settled: boolean; value?: T };

/** How long the form stays idle on a row before its neighbours are fetched. */
export const ADJACENT_PREFETCH_DELAY = 80;

/** The rows before and after the shown one, fetched ahead so stepping to them needs no wait. */
export class AdjacentPrefetch<T> {
  #scope = "";
  #entries = new Map<string, Entry<T>>();
  #capacity: number;

  constructor(capacity = 8) {
    this.#capacity = capacity;
  }

  /** Starts fetching the row next to `anchor`, unless it has arrived or is on its way. */
  prefetch(scope: AdjacentScope, anchor: AdjacentAnchor, direction: AdjacentDirection, fetch: () => Promise<T>): void {
    this.#enter(scope);
    const key = entryKey(anchor, direction);
    if (this.#entries.has(key)) return;
    const entry: Entry<T> = { promise: Promise.resolve(undefined), settled: false };
    entry.promise = Promise.resolve().then(fetch).then(
      (value) => {
        entry.settled = true;
        entry.value = value;
        return value;
      },
      () => {
        // A failed fetch is forgotten, so stepping asks the server again.
        if (this.#entries.get(key) === entry) this.#entries.delete(key);
        return undefined;
      },
    );
    this.#entries.set(key, entry);
    while (this.#entries.size > this.#capacity) this.#entries.delete(this.#entries.keys().next().value!);
  }

  /** The row next to `anchor`, when it has already arrived. */
  ready(scope: AdjacentScope, anchor: AdjacentAnchor, direction: AdjacentDirection): T | undefined {
    this.#enter(scope);
    const entry = this.#entries.get(entryKey(anchor, direction));
    return entry?.settled ? entry.value : undefined;
  }

  /** The row next to `anchor` still on its way; it resolves to `undefined` when that fetch fails. */
  pending(scope: AdjacentScope, anchor: AdjacentAnchor, direction: AdjacentDirection): Promise<T | undefined> | undefined {
    this.#enter(scope);
    const entry = this.#entries.get(entryKey(anchor, direction));
    return entry && !entry.settled ? entry.promise : undefined;
  }

  clear(): void {
    this.#scope = "";
    this.#entries.clear();
  }

  #enter(scope: AdjacentScope): void {
    const key = JSON.stringify([scope.profile, scope.table, scope.navigationMode, scope.dataRevision]);
    if (key === this.#scope) return;
    this.#scope = key;
    this.#entries.clear();
  }
}

function entryKey(anchor: AdjacentAnchor, direction: AdjacentDirection): string {
  return JSON.stringify([anchor.id, anchor.position, direction]);
}
