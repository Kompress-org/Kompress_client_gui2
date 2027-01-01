import { CancelledError, type QueryFilters, type QueryKey } from "@tanstack/react-query";
import type { SearchHit } from "@/records/api";
import { invalidateReads, outdateReads, queryClient, unsharedRequest, type ServerRead } from "../shared/api/queryClient.ts";

type Listener = () => void;

export type WorkspaceResource<T> = {
  query: ServerRead<T>;
  get: () => T | undefined;
  fetch: (options?: { force?: boolean }) => Promise<T>;
  set: (value: T) => void;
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
  getTableStructure: (profile: string, table: string) => Promise<any>;
  /** The newest few rows. */
  getTableSample: (profile: string, table: string) => Promise<SearchHit[]>;
  listColumnTypes: () => Promise<ColumnTypes>;
  getRecordCount: (profile: string, table: string) => Promise<number>;
};

let nextSession = 0;

function createWorkspaceSession(api: WorkspaceMetadataApi, isCurrent: () => boolean) {
  // Everything cached for a session is keyed under it, so leaving the session removes all of it at once.
  const queryKey: QueryKey = ["session", nextSession++];
  const workspaceKey: QueryKey = [...queryKey, "workspace"];

  function requireCurrent() {
    if (!isCurrent()) throw new Error("Workspace session changed");
  }

  /**
   * Answers from the cache while it is fresh, and otherwise shares one request with everybody who asks. Its failure is final.
   * Only the failure of a guess is not: a caller who still wants the answer then asks for the first time.
   */
  async function read<T>(query: ServerRead<T>, wanted = () => true): Promise<T> {
    while (true) {
      requireCurrent();
      const earlier = unsharedRequest(query);
      if (!earlier) break;
      await earlier.catch((error) => { if (!wanted()) throw error; });
    }
    try {
      return await queryClient.query(query);
    } catch (error) {
      requireCurrent();
      throw error;
    }
  }

  function resource<T>(name: QueryKey, loader: () => Promise<T>, staleTime = 30_000, invalidate: (filters: QueryFilters) => void = invalidateReads): WorkspaceResource<T> {
    const query: ServerRead<T> = {
      queryKey: [...workspaceKey, ...name],
      async queryFn() {
        requireCurrent();
        const value = await loader();
        requireCurrent();
        return value;
      },
      staleTime,
      gcTime: Infinity,
    };
    const filters = { queryKey: query.queryKey, exact: true };
    return {
      query,
      get: () => isCurrent() ? queryClient.getQueryData<T>(query.queryKey) : undefined,
      async fetch({ force = false } = {}) {
        while (true) {
          try {
            return await read(force ? { ...query, staleTime: 0 } : query);
          } catch (error) {
            // Dropped by an invalidation: the answer after the change is the one the caller needs.
            if (!(error instanceof CancelledError)) throw error;
          }
        }
      },
      set(value) {
        if (!isCurrent()) return;
        void queryClient.cancelQueries(filters, { silent: true });
        queryClient.setQueryData(query.queryKey, value);
      },
      invalidate: () => invalidate(filters),
    };
  }

  const profileTree = resource(["profileTree"], api.getProfileTree);
  const tableCatalog = (profile?: string) => resource(["tableCatalog", profile ?? null], async () => {
    const catalog = await api.getTableCatalog(profile);
    const tables = Array.isArray(catalog) ? catalog : catalog?.tables;
    if (!Array.isArray(tables)) throw new Error("Invalid table catalog");
    return tables.map((table): WorkspaceTable => typeof table === "string" ? { name: table } : table);
  });
  const profileDetails = (profile: string) => resource(["profileDetails", profile], () => api.getProfileDetails(profile));
  const invalidateStructures = (profile: string) => invalidateReads({ queryKey: [...workspaceKey, "tableStructure", profile] });

  return {
    queryKey,
    isCurrent,
    read,
    profileTree,
    columnTypes: resource(["columnTypes"], api.listColumnTypes, Infinity),
    tableCatalog,
    profileDetails,
    /** Kept until it is invalidated, so a form built on it does not change while it is filled in. */
    tableStructure: (profile: string, table: string) => resource(["tableStructure", profile, table], () => api.getTableStructure(profile, table), Infinity),
    tableSample: (profile: string, table: string) => resource(["tableSample", profile, table], () => api.getTableSample(profile, table)),
    recordCount: (profile: string, table: string) => resource(["recordCount", profile, table], () => api.getRecordCount(profile, table), 10_000, outdateReads),
    invalidateProfile(profile: string) {
      profileTree.invalidate();
      tableCatalog(profile).invalidate();
      profileDetails(profile).invalidate();
      invalidateStructures(profile);
    },
    invalidateStructures,
    invalidateCounts() {
      outdateReads({ queryKey: [...workspaceKey, "recordCount"] });
    },
    invalidateAll() {
      invalidateReads({ queryKey: workspaceKey });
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
      if (previous) queryClient.removeQueries({ queryKey: previous.queryKey });
      listeners.forEach((listener) => listener());
    },
  };
}
