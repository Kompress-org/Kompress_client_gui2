type Entry<T> = { value: T; storedAt: number } | { pending: Promise<T>; background: boolean };

export class TablePrefetchCache<T> {
  #scope: string | undefined;
  #entries = new Map<string, Entry<T>>();
  #capacity: number;
  #ttlMs: number;
  #maxConcurrentPrefetches: number;
  #prefetches = 0;

  constructor({ capacity = 16, ttlMs = 20_000, maxConcurrentPrefetches = 4 }: {
    capacity?: number; ttlMs?: number; maxConcurrentPrefetches?: number;
  } = {}) {
    this.#capacity = capacity;
    this.#ttlMs = ttlMs;
    this.#maxConcurrentPrefetches = maxConcurrentPrefetches;
  }

  peekReady(scope: string, key: string): T | undefined {
    const entry = this.#get(scope, key);
    return entry && "value" in entry ? entry.value : undefined;
  }

  prefetch(scope: string, key: string, loader: () => Promise<T>): Promise<T | undefined> {
    const entry = this.#get(scope, key);
    if (entry) return "value" in entry ? Promise.resolve(entry.value) : entry.pending.catch(() => undefined);
    if (this.#prefetches >= this.#maxConcurrentPrefetches) return Promise.resolve(undefined);
    return this.#start(key, loader, true).catch(() => undefined);
  }

  getOrFetch(scope: string, key: string, loader: () => Promise<T>, { force = false }: { force?: boolean } = {}): Promise<T> {
    const entry = this.#get(scope, key);
    if (force || !entry) return this.#start(key, loader, false);
    if ("value" in entry) return Promise.resolve(entry.value);
    if (!entry.background) return entry.pending;

    const entries = this.#entries;
    const retry = () => entries === this.#entries
      ? this.getOrFetch(scope, key, loader)
      : Promise.resolve().then(loader);
    return entry.pending.then((value) => value === undefined ? retry() : value, retry);
  }

  set(scope: string, key: string, value: T): void {
    this.#enter(scope);
    this.#store(key, { value, storedAt: Date.now() });
  }

  invalidate(predicate?: (key: string) => boolean): void {
    for (const key of this.#entries.keys()) {
      if (!predicate || predicate(key)) this.#entries.delete(key);
    }
  }

  clear(): void {
    this.#scope = undefined;
    this.#entries = new Map();
  }

  #enter(scope: string): void {
    if (scope === this.#scope) return;
    this.clear();
    this.#scope = scope;
  }

  #get(scope: string, key: string): Entry<T> | undefined {
    this.#enter(scope);
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    this.#entries.delete(key);
    if ("storedAt" in entry && Date.now() - entry.storedAt >= this.#ttlMs) return undefined;
    this.#entries.set(key, entry);
    return entry;
  }

  #store(key: string, entry: Entry<T>): void {
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    while (this.#entries.size > this.#capacity && this.#entries.size) {
      this.#entries.delete(this.#entries.keys().next().value!);
    }
  }

  #start(key: string, loader: () => Promise<T>, background: boolean): Promise<T> {
    if (background) this.#prefetches += 1;
    const pending = Promise.resolve().then(loader).then((value) => {
      if (this.#entries.get(key) === entry) {
        if (background && value === undefined) this.#entries.delete(key);
        else this.#entries.set(key, { value, storedAt: Date.now() });
      }
      return value;
    }, (error) => {
      if (this.#entries.get(key) === entry) this.#entries.delete(key);
      throw error;
    }).finally(() => {
      if (background) this.#prefetches -= 1;
    });
    const entry = { pending, background };
    this.#store(key, entry);
    return pending;
  }
}
