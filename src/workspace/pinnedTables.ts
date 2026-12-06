export const PINNED_TABLES_STORAGE_LIMIT = 32 * 1024;
export const PINNED_TABLES_LIMIT = 50;

export function pinnedTablesStorageKey(owner: string, profile: string): string {
  return `workspace:pinnedTables:${owner}:${profile}`;
}

export function normalizePinnedTables(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const name = item.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
    if (result.length >= PINNED_TABLES_LIMIT) break;
  }
  return result;
}

export function parsePinnedTables(raw: string | null): string[] {
  if (!raw || raw.length > PINNED_TABLES_STORAGE_LIMIT) return [];
  try {
    return normalizePinnedTables(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function readPinnedTables(
  owner: string,
  profile: string,
  storage: Pick<Storage, "getItem"> | null | undefined = defaultStorage(),
): string[] {
  if (!owner || !profile || !storage) return [];
  try {
    return parsePinnedTables(storage.getItem(pinnedTablesStorageKey(owner, profile)));
  } catch {
    return [];
  }
}

export function writePinnedTables(
  owner: string,
  profile: string,
  tables: readonly string[],
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null | undefined = defaultStorage(),
): string[] {
  const normalized = normalizePinnedTables(tables);
  if (!owner || !profile || !storage) return normalized;
  const key = pinnedTablesStorageKey(owner, profile);
  try {
    if (normalized.length === 0) {
      storage.removeItem(key);
    } else {
      const serialized = JSON.stringify(normalized);
      if (storage.getItem(key) !== serialized) storage.setItem(key, serialized);
    }
  } catch {}
  return normalized;
}

export function isTablePinned(pinned: readonly string[], table: string): boolean {
  const name = table.trim();
  return !!name && pinned.includes(name);
}

export function togglePinnedTable(pinned: readonly string[], table: string): string[] {
  const name = table.trim();
  if (!name) return normalizePinnedTables(pinned);
  const current = normalizePinnedTables(pinned);
  if (current.includes(name)) return current.filter((item) => item !== name);
  return normalizePinnedTables([...current, name]);
}

export function reconcilePinnedTables(
  pinned: readonly string[],
  availableTables: ReadonlySet<string>,
): string[] {
  return normalizePinnedTables(pinned.filter((name) => availableTables.has(name)));
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

type Listener = () => void;

const EMPTY_PINNED: readonly string[] = Object.freeze([]);
const cache = new Map<string, readonly string[]>();
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

export const pinnedTablesStore = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getSnapshot(owner: string, profile: string): readonly string[] {
    if (!owner || !profile) return EMPTY_PINNED;
    const key = pinnedTablesStorageKey(owner, profile);
    const existing = cache.get(key);
    if (existing) return existing;
    const loaded = Object.freeze(readPinnedTables(owner, profile));
    cache.set(key, loaded);
    return loaded;
  },
  toggle(owner: string, profile: string, table: string): readonly string[] {
    if (!owner || !profile || !table.trim()) return EMPTY_PINNED;
    const current = this.getSnapshot(owner, profile);
    const next = Object.freeze(writePinnedTables(owner, profile, togglePinnedTable(current, table)));
    cache.set(pinnedTablesStorageKey(owner, profile), next);
    emit();
    return next;
  },
  reconcile(owner: string, profile: string, availableTables: ReadonlySet<string>): readonly string[] {
    if (!owner || !profile) return EMPTY_PINNED;
    const current = this.getSnapshot(owner, profile);
    const reconciled = reconcilePinnedTables(current, availableTables);
    if (reconciled.length === current.length && reconciled.every((item, index) => item === current[index])) {
      return current;
    }
    const next = Object.freeze(writePinnedTables(owner, profile, reconciled));
    cache.set(pinnedTablesStorageKey(owner, profile), next);
    emit();
    return next;
  },
  resetCache(): void {
    cache.clear();
    emit();
  },
};
