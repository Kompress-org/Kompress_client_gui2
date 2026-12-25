type Entry<T> = { value: T } | { pending: Promise<T | null> };

export class LinkHydrationCache<T> {
  #scopeKey: string | undefined;
  #entries = new Map<string, Entry<T>>();
  #capacity: number;

  constructor(capacity = 64) {
    this.#capacity = capacity;
  }

  peekReady(scopeKey: string, tableName: string, id: string): T | undefined {
    if (scopeKey !== this.#scopeKey) return undefined;
    const existing = this.#entries.get(JSON.stringify([tableName, id]));
    return existing && "value" in existing ? existing.value : undefined;
  }

  getOrFetch(scopeKey: string, tableName: string, id: string, loader: () => Promise<T | null>): T | Promise<T | null> {
    if (scopeKey !== this.#scopeKey) {
      this.#entries.clear();
      this.#scopeKey = scopeKey;
    }

    const key = JSON.stringify([tableName, id]);
    const existing = this.#entries.get(key);
    if (existing) return "value" in existing ? existing.value : existing.pending;

    const pending: Promise<T | null> = Promise.resolve().then(loader).catch(() => null).then((value) => {
      const current = this.#entries.get(key);
      if (current && "pending" in current && current.pending === pending) {
        if (value === null) this.#entries.delete(key);
        else this.#entries.set(key, { value });
      }
      return value;
    });
    this.#entries.set(key, { pending });
    if (this.#entries.size > this.#capacity) {
      const oldest = this.#entries.keys().next();
      if (!oldest.done) this.#entries.delete(oldest.value);
    }
    return pending;
  }

  clear(): void {
    this.#scopeKey = undefined;
    this.#entries.clear();
  }
}
