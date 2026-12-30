type Listener = () => void;

type FetchOptions = { force?: boolean; maxAgeMs?: number };

type CacheEntry<T> = {
  value?: T;
  storedAt?: number;
  pending?: Promise<T>;
};

export class ResourceCache<T> {
  private entries = new Map<string, CacheEntry<T>>();
  private listeners = new Map<string, Set<Listener>>();

  get(key: string): T | undefined {
    return this.entries.get(key)?.value;
  }

  fetch(key: string, loader: () => Promise<T>, { force = false, maxAgeMs = 30_000 }: FetchOptions = {}): Promise<T> {
    const entry = this.entries.get(key) ?? {};
    if (entry.pending) return entry.pending;
    if (!force && entry.value !== undefined && entry.storedAt !== undefined && Date.now() - entry.storedAt < maxAgeMs) {
      return Promise.resolve(entry.value);
    }

    const pending = Promise.resolve().then(loader).then((value) => {
      if (this.entries.get(key) === entry) this.set(key, value);
      return value;
    }).finally(() => {
      if (this.entries.get(key) === entry) entry.pending = undefined;
    });
    entry.pending = pending;
    this.entries.set(key, entry);
    return pending;
  }

  set(key: string, value: T) {
    this.entries.set(key, { value, storedAt: Date.now() });
    this.notify(key);
  }

  invalidate(prefixOrPredicate: string | ((key: string) => boolean)) {
    for (const [key, entry] of this.entries) {
      const matches = typeof prefixOrPredicate === "string" ? key.startsWith(prefixOrPredicate) : prefixOrPredicate(key);
      if (matches) this.entries.set(key, { value: entry.value });
    }
  }

  clear() {
    const keys = [...this.entries.keys()];
    this.entries.clear();
    for (const key of keys) this.notify(key);
  }

  subscribe(key: string, listener: Listener): () => void {
    const listeners = this.listeners.get(key) ?? new Set<Listener>();
    const subscription = () => listener();
    listeners.add(subscription);
    this.listeners.set(key, listeners);
    return () => {
      if (listeners.delete(subscription) && listeners.size === 0) this.listeners.delete(key);
    };
  }

  private notify(key: string) {
    this.listeners.get(key)?.forEach((listener) => listener());
  }
}

export type WorkspaceResource<T> = {
  get: () => T | undefined;
  fetch: (options?: FetchOptions) => Promise<T>;
  set: (value: T) => void;
  subscribe: (listener: Listener) => () => void;
  invalidate: () => void;
};

export type WorkspaceTable = {
  name?: string;
  table_name?: string;
  tableName?: string;
  id?: string | number;
  profile_name?: string;
  profileName?: string;
  table_kind?: number;
  tableKind?: number;
  global?: boolean;
  depends_on?: TableDependency[];
  dependsOn?: TableDependency[];
  group?: WorkspaceTableGroup | null;
  qr_input_config?: { enabled?: boolean; field_mappings?: Array<{ qr_field?: number | string; qrField?: number | string; column_name?: string; columnName?: string }> } | null;
  qrInputConfig?: { enabled?: boolean; field_mappings?: Array<{ qr_field?: number | string; qrField?: number | string; column_name?: string; columnName?: string }> } | null;
};

/** What the server lists the table with: the module that created it or its document template. */
export type WorkspaceTableGroup =
  | { Module: { id: string; title: string; translations: Record<string, string> } }
  | { TemplateRootTable: string };

type TableDependency = string | { table_name?: string; tableName?: string; column_name?: string; columnName?: string };

export function workspaceTableName(table: WorkspaceTable): string {
  return String(table.name ?? table.table_name ?? table.tableName ?? table.id ?? "");
}

export type ProfileTree = {
  profiles?: { name: string; tables?: WorkspaceTable[] }[];
  shared_profile_name?: string;
  sharedProfileName?: string;
  enabled_modules?: Record<string, { module_ids: string[] }>;
};

export function workspaceProfileNames(tree: ProfileTree): string[] {
  return (tree.profiles ?? []).map((profile) => String(profile.name)).filter(Boolean);
}

export function workspaceSharedProfile(tree: ProfileTree | undefined): string {
  return String(tree?.shared_profile_name ?? tree?.sharedProfileName ?? "");
}

/** Every profile that can be selected, the shared one included. */
export function availableProfiles(tree: ProfileTree): Set<string> {
  return new Set([workspaceSharedProfile(tree), ...workspaceProfileNames(tree)].filter(Boolean));
}

type ColumnTypes = { currency_codes?: string[]; currencyCodes?: string[] };
type CatalogTables = (WorkspaceTable | string)[];
type ProfileDetails = {
  tables?: {
    id?: string | number;
    name: string;
    global?: boolean;
    columns?: {
      name: string;
      field_type?: string;
      link_target?: string | null;
      linked_value?: { link_column: string; source_column: string } | null;
      child_reference?: { profile_name: string; table_name: string; link_column: string } | null;
    }[];
    row_display_columns?: string[];
    scripts?: unknown[];
    ui_helper?: unknown;
    uiHelper?: unknown;
  }[];
};

type WorkspaceMetadataApi = {
  getProfileTree: () => Promise<ProfileTree>;
  getTableCatalog: (profile?: string) => Promise<{ tables: CatalogTables } | CatalogTables>;
  getProfileDetails: (profile: string) => Promise<ProfileDetails>;
  listColumnTypes: () => Promise<ColumnTypes>;
  getRecordCount: (profile: string, table: string) => Promise<number>;
};

function createWorkspaceSession(api: WorkspaceMetadataApi, isCurrent: () => boolean) {
  const trees = new ResourceCache<ProfileTree>();
  const catalogs = new ResourceCache<WorkspaceTable[]>();
  const details = new ResourceCache<ProfileDetails>();
  const types = new ResourceCache<ColumnTypes>();
  const counts = new ResourceCache<number>();

  function resource<T>(cache: ResourceCache<T>, key: string, loader: () => Promise<T>, maxAgeMs?: number): WorkspaceResource<T> {
    async function load() {
      if (!isCurrent()) throw new Error("Workspace session changed");
      const value = await loader();
      if (!isCurrent()) throw new Error("Workspace session changed");
      return value;
    }
    return {
      get: () => isCurrent() ? cache.get(key) : undefined,
      fetch: (options) => isCurrent()
        ? cache.fetch(key, load, { maxAgeMs, ...options })
        : Promise.reject(new Error("Workspace session changed")),
      set: (value) => { if (isCurrent()) cache.set(key, value); },
      subscribe: (listener) => cache.subscribe(key, listener),
      invalidate: () => cache.invalidate((entry) => entry === key),
    };
  }

  const profileTree = resource(trees, "profileTree", api.getProfileTree);
  const tableCatalog = (profile?: string) => resource(catalogs, JSON.stringify([profile]), async () => {
    const catalog = await api.getTableCatalog(profile);
    const tables = Array.isArray(catalog) ? catalog : catalog?.tables;
    if (!Array.isArray(tables)) throw new Error("Invalid table catalog");
    return tables.map((table) => typeof table === "string" ? { name: table } : table);
  });
  const resources = [trees, catalogs, details, types, counts];

  return {
    isCurrent,
    profileTree,
    columnTypes: resource(types, "columnTypes", api.listColumnTypes, Infinity),
    tableCatalog,
    profileDetails: (profile: string) => resource(details, JSON.stringify([profile]), () => api.getProfileDetails(profile)),
    recordCount: (profile: string, table: string) => resource(counts, JSON.stringify([profile, table]), () => api.getRecordCount(profile, table), 10_000),
    invalidateProfile(profile: string) {
      profileTree.invalidate();
      tableCatalog(profile).invalidate();
      details.invalidate((key) => key === JSON.stringify([profile]));
    },
    invalidateCounts() {
      counts.invalidate("");
    },
    invalidateAll() {
      for (const cache of resources) cache.invalidate("");
    },
    clear() {
      for (const cache of resources) cache.clear();
    },
  };
}

export type WorkspaceSession = ReturnType<typeof createWorkspaceSession>;

export function createWorkspaceCache(api: WorkspaceMetadataApi) {
  let scope: string | null = null;
  let session: WorkspaceSession | null = null;
  const listeners = new Set<Listener>();

  return {
    getSession: () => session,
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    resetWorkspaceCacheIfScopeChanged(next: string | null) {
      if (scope === next) return;
      const previous = session;
      scope = next;
      if (next === null) {
        session = null;
      } else {
        const current: WorkspaceSession = createWorkspaceSession(api, () => session === current);
        session = current;
      }
      previous?.clear();
      listeners.forEach((listener) => listener());
    },
  };
}
