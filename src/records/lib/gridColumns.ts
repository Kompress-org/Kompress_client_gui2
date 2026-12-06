export type GridColumnsScope = {
  serverId: string;
  userId: string;
  profile: string;
  table: string;
};

export type GridColumnsMode = "exclude" | "include";

export type GridColumnsPreference = {
  version: 1;
  /**
   * "exclude": show every column except `columns` (new schema columns appear automatically).
   * "include": show only `columns` (focused views stay clean when new schema columns are added).
   */
  mode: GridColumnsMode;
  columns: string[];
  /**
   * When false, all columns are shown while preserving the saved selection so it can be
   * re-enabled in one click until reset or replaced.
   */
  enabled: boolean;
};

export type SavedGridColumnsSummary = {
  enabled: boolean;
  /** Number of current table columns visible when this saved view is enabled. */
  visibleCount: number;
  /** Whether enabling this preference actually hides at least one current column. */
  hasEffect: boolean;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const STORAGE_PREFIX = "grid:columns:";
const STORAGE_LIMIT = 64 * 1024;
const MAX_STORED_COLUMNS = 1000;

function uniqueKeys(keys: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

export function gridColumnsStorageKey(scope: GridColumnsScope): string {
  return `${STORAGE_PREFIX}${JSON.stringify([scope.serverId, scope.userId, scope.profile, scope.table])}`;
}

export function parseGridColumnsPreference(raw: string | null): GridColumnsPreference | null {
  if (!raw || raw.length > STORAGE_LIMIT) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const candidate = parsed as Record<string, unknown>;
    if (candidate.version !== 1) return null;
    if (candidate.mode !== "exclude" && candidate.mode !== "include") return null;
    if (typeof candidate.enabled !== "boolean") return null;
    if (!Array.isArray(candidate.columns)) return null;
    const columns: string[] = [];
    const seen = new Set<string>();
    for (const item of candidate.columns) {
      if (typeof item !== "string" || !item || seen.has(item)) continue;
      seen.add(item);
      columns.push(item);
      if (columns.length >= MAX_STORED_COLUMNS) break;
    }
    if (candidate.mode === "exclude" && columns.length === 0) return null;
    return { version: 1, mode: candidate.mode, columns, enabled: candidate.enabled };
  } catch {
    return null;
  }
}

/**
 * Resolves which current table columns should be hidden for a preference.
 * Guards against stale schemas where an "include" selection no longer matches any column.
 */
export function resolveHiddenColumns(
  preference: GridColumnsPreference | null,
  fieldKeys: readonly string[],
  options: { ignoreEnabled?: boolean } = {},
): Set<string> {
  if (!preference || (!options.ignoreEnabled && !preference.enabled)) return new Set();
  const fields = uniqueKeys(fieldKeys);
  if (fields.length === 0) return new Set();
  const fieldSet = new Set(fields);
  if (preference.mode === "exclude") {
    const hidden = new Set<string>();
    for (const key of preference.columns) {
      if (fieldSet.has(key)) hidden.add(key);
    }
    return hidden;
  }
  const included = new Set<string>();
  for (const key of preference.columns) {
    if (fieldSet.has(key)) included.add(key);
  }
  // If every saved column was deleted or renamed on the server, fall back to showing everything
  // instead of trapping the user on an empty grid. An explicit "Hide all" stores columns: [].
  if (preference.columns.length > 0 && included.size === 0) return new Set();
  const hidden = new Set<string>();
  for (const key of fields) {
    if (!included.has(key)) hidden.add(key);
  }
  return hidden;
}

/** Summarizes a saved preference against the current table schema. */
export function summarizeSavedGridColumns(
  preference: GridColumnsPreference | null,
  fieldKeys: readonly string[],
): SavedGridColumnsSummary | null {
  if (!preference) return null;
  const fields = uniqueKeys(fieldKeys);
  if (fields.length === 0) return null;
  const wouldHide = resolveHiddenColumns(preference, fields, { ignoreEnabled: true });
  const visibleCount = Math.max(0, fields.length - wouldHide.size);
  const hasEffect = wouldHide.size > 0;
  if (!hasEffect) return null;
  return { enabled: preference.enabled, visibleCount, hasEffect };
}

function preferenceFromHidden(
  hidden: ReadonlySet<string>,
  fields: readonly string[],
  preferInclude: boolean,
): GridColumnsPreference | null {
  if (fields.length === 0 || hidden.size === 0) return null;
  if (hidden.size >= fields.length) {
    return { version: 1, mode: "include", columns: [], enabled: true };
  }
  if (preferInclude) {
    return {
      version: 1,
      mode: "include",
      columns: fields.filter((key) => !hidden.has(key)),
      enabled: true,
    };
  }
  return {
    version: 1,
    mode: "exclude",
    columns: fields.filter((key) => hidden.has(key)),
    enabled: true,
  };
}

export function toggleGridColumn(
  preference: GridColumnsPreference | null,
  fieldKeys: readonly string[],
  dataKey: string,
  visible: boolean,
): GridColumnsPreference | null {
  return setGridColumnsVisible(preference, fieldKeys, [dataKey], visible);
}

export function setGridColumnsVisible(
  preference: GridColumnsPreference | null,
  fieldKeys: readonly string[],
  targetKeys: readonly string[],
  visible: boolean,
): GridColumnsPreference | null {
  const fields = uniqueKeys(fieldKeys);
  if (fields.length === 0) return preference;
  const fieldSet = new Set(fields);
  const hidden = resolveHiddenColumns(preference, fields);
  for (const key of targetKeys) {
    if (!fieldSet.has(key)) continue;
    if (visible) hidden.delete(key);
    else hidden.add(key);
  }
  const preferInclude = Boolean(preference?.enabled && preference.mode === "include");
  return preferenceFromHidden(hidden, fields, preferInclude);
}

export function setGridColumnsOnly(
  fieldKeys: readonly string[],
  visibleKeys: readonly string[],
): GridColumnsPreference | null {
  const fields = uniqueKeys(fieldKeys);
  if (fields.length === 0) return null;
  const visibleSet = new Set(visibleKeys);
  const shown = fields.filter((key) => visibleSet.has(key));
  if (shown.length === fields.length) return null;
  return { version: 1, mode: "include", columns: shown, enabled: true };
}

export function setGridColumnsEnabled(
  preference: GridColumnsPreference | null,
  fieldKeys: readonly string[],
  enabled: boolean,
): GridColumnsPreference | null {
  if (!preference) return null;
  if (enabled) {
    const summary = summarizeSavedGridColumns(preference, fieldKeys);
    return summary ? { ...preference, enabled: true } : null;
  }
  // A 0-column "Hide all" state isn't worth preserving as a paused preset when turning off.
  if (preference.mode === "include" && preference.columns.length === 0) return null;
  const summary = summarizeSavedGridColumns(preference, fieldKeys);
  if (fieldKeys.length > 0 && !summary) return null;
  return { ...preference, enabled: false };
}

// ── Reactive localStorage-backed store (safe for useSyncExternalStore) ───────

type CacheEntry = { raw: string | null; value: GridColumnsPreference | null };

const snapshotCache = new Map<string, CacheEntry>();
const memoryFallback = new Map<string, GridColumnsPreference | null>();
const listenersByKey = new Map<string, Set<() => void>>();
let storageEventWired = false;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function notifyKey(storageKey: string) {
  const listeners = listenersByKey.get(storageKey);
  if (!listeners) return;
  for (const listener of listeners) listener();
}

function ensureStorageListener() {
  if (storageEventWired || typeof window === "undefined") return;
  storageEventWired = true;
  window.addEventListener("storage", (event) => {
    if (event.key === null) {
      snapshotCache.clear();
      for (const key of listenersByKey.keys()) notifyKey(key);
      return;
    }
    if (!event.key.startsWith(STORAGE_PREFIX)) return;
    snapshotCache.delete(event.key);
    memoryFallback.delete(event.key);
    notifyKey(event.key);
  });
}

export function readGridColumnsPreference(
  storageKey: string,
  storage: StorageLike | null = defaultStorage(),
): GridColumnsPreference | null {
  if (memoryFallback.has(storageKey)) return memoryFallback.get(storageKey) ?? null;
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(storageKey);
  } catch {
    return null;
  }
  const cached = snapshotCache.get(storageKey);
  if (cached && cached.raw === raw) return cached.value;
  const value = parseGridColumnsPreference(raw);
  snapshotCache.set(storageKey, { raw, value });
  return value;
}

export function writeGridColumnsPreference(
  storageKey: string,
  preference: GridColumnsPreference | null,
  storage: StorageLike | null = defaultStorage(),
): void {
  const raw = preference ? JSON.stringify(preference) : null;
  if (storage) {
    try {
      if (raw === null) storage.removeItem(storageKey);
      else storage.setItem(storageKey, raw);
      memoryFallback.delete(storageKey);
      snapshotCache.set(storageKey, { raw, value: preference });
    } catch {
      memoryFallback.set(storageKey, preference);
    }
  } else {
    memoryFallback.set(storageKey, preference);
  }
  notifyKey(storageKey);
}

export function subscribeGridColumnsPreference(storageKey: string, listener: () => void): () => void {
  ensureStorageListener();
  let set = listenersByKey.get(storageKey);
  if (!set) {
    set = new Set();
    listenersByKey.set(storageKey, set);
  }
  set.add(listener);
  return () => {
    const current = listenersByKey.get(storageKey);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listenersByKey.delete(storageKey);
  };
}

/** Test-only helper to clear in-memory caches between isolated test cases. */
export function resetGridColumnsStoreForTests() {
  snapshotCache.clear();
  memoryFallback.clear();
  listenersByKey.clear();
}
