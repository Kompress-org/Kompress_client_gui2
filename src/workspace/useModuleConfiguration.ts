import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { QueryObserver, skipToken, useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { queryClient } from "@/shared/api/queryClient";
import { workspaceApi } from "@/workspace/api";
import { tablesApi } from "@/tables/api";
import { recordsApi } from "@/records/api";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { canManage, STRUCT_PROFILE } from "@/auth/authz";
import { enabledModulesInTree, moduleScopeKey, validModuleScope, type ModuleConfiguration, type ModuleScope } from "@/modules/shared/modules";
import { availableProfiles, createWorkspaceCache, workspaceProfileNames, type WorkspaceResource } from "@/workspace/workspaceCache";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";

// Newest rows the table search shows, so a table is recognised by what it holds.
const TABLE_SAMPLE_ROWS = 8;

const workspaceCache = createWorkspaceCache({
  ...workspaceApi,
  ...tablesApi,
  ...recordsApi,
  getTableSample: (profile, table) => recordsApi.search(profile, table, "", [], TABLE_SAMPLE_ROWS, 0).then(({ hits }) => hits ?? []),
});
let workspaceScope: string | null = null;
let unsubscribeProfileTree: (() => void) | undefined;

function syncWorkspaceSession() {
  const { authenticated, serverId, userId } = useAuth.getState();
  const { endpoint } = useConnection.getState();
  const scope = authenticated && serverId && userId
    ? JSON.stringify([serverId, userId, endpoint])
    : null;
  if (scope === workspaceScope) return;

  unsubscribeProfileTree?.();
  if (workspaceScope !== null) useWorkspace.getState().setProfiles([]);
  workspaceScope = scope;
  workspaceCache.resetWorkspaceCacheIfScopeChanged(scope);
  const session = workspaceCache.getSession();
  let missing = "";
  unsubscribeProfileTree = session ? new QueryObserver(queryClient, {
    ...session.profileTree.query, enabled: false, notifyOnChangeProps: ["data"],
  }).subscribe(({ data: tree }) => {
    if (!tree) return;
    const workspace = useWorkspace.getState();
    workspace.setProfiles(workspaceProfileNames(tree));
    // Nothing is ever selected here, not even when none is. A missing profile stays selected until the person
    // chooses another. Each one is reported once.
    const { selectedProfile } = useWorkspace.getState();
    const gone = selectedProfile && !availableProfiles(tree).has(selectedProfile) ? selectedProfile : "";
    if (gone && gone !== missing) toast.warning(tr("profile-missing", { profile: gone }), { id: "profile-missing" });
    missing = gone;
  }) : undefined;
}

useAuth.subscribe(syncWorkspaceSession);
useConnection.subscribe(syncWorkspaceSession);
syncWorkspaceSession();

export function useWorkspaceSession() {
  return useSyncExternalStore(workspaceCache.subscribe, workspaceCache.getSession);
}

const NO_RESOURCE = { queryKey: ["no-resource"], queryFn: skipToken } as const;

/**
 * What is cached for a resource, and the error of its last request. With `load` it is also asked for while it is missing
 * or out of date, and again after every invalidation. Counts are only marked as out of date, since rows are saved too often.
 */
export function useWorkspaceQuery<T>(resource: WorkspaceResource<T> | undefined, load = false) {
  return useQuery<T>({ ...(resource?.query ?? NO_RESOURCE), enabled: load && !!resource });
}

export function useWorkspaceResource<T>(resource: WorkspaceResource<T> | undefined, load = false): T | undefined {
  return useWorkspaceQuery(resource, load).data;
}

const useModuleRevision = create<{ revision: number; invalidate: () => void }>((set) => ({
  revision: 0,
  invalidate: () => set(({ revision }) => ({ revision: revision + 1 })),
}));

export function invalidateModuleConfiguration() {
  workspaceCache.getSession()?.invalidateAll();
  useWorkspace.getState().bumpSchemaRevision();
  useModuleRevision.getState().invalidate();
}

const NO_MODULES: string[] = [];

// Readable by every role, unlike useModuleConfiguration. Empty until the server
// has answered, so a module never shows up before it is known to be enabled.
export function useModuleTree(profile: string) {
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const revision = useModuleRevision((state) => state.revision);
  useEffect(() => {
    if (profile) void session?.profileTree.fetch().catch(() => {});
  }, [session, profile, revision]);
  return tree;
}

export function useEnabledModules(profile: string): string[] {
  const tree = useModuleTree(profile);
  return useMemo(() => tree && profile ? enabledModulesInTree(tree, profile) : NO_MODULES, [tree, profile]);
}

export function useModuleConfiguration(scope: ModuleScope) {
  const auth = useAuth();
  const connection = useConnection();
  const revision = useModuleRevision((state) => state.revision);
  const canInspect = auth.authenticated && canManage(auth.permissions, STRUCT_PROFILE);
  const valid = validModuleScope(scope);
  const key = JSON.stringify([auth.serverId, auth.username, connection.endpoint, connection.status, canInspect, moduleScopeKey(scope), revision]);
  const [state, setState] = useState<{ key: string; configuration: ModuleConfiguration | null; error: string }>({ key: "", configuration: null, error: "" });
  useEffect(() => {
    if (!canInspect || !valid) return;
    let cancelled = false;
    void workspaceApi.getModuleConfiguration(scope).then((configuration) => {
      if (moduleScopeKey(configuration.scope) !== moduleScopeKey(scope)) throw new Error("Server returned a different module scope");
      if (!cancelled) setState({ key, configuration, error: "" });
    }).catch((error) => {
      if (!cancelled) setState({ key, configuration: null, error: translateError(error) });
    });
    return () => { cancelled = true; };
  }, [key]);
  const current = state.key === key;
  return {
    scope,
    configuration: current ? state.configuration : null,
    error: current ? state.error : "",
    loading: canInspect && valid && !current,
    canInspect,
    refresh: invalidateModuleConfiguration,
    revision,
  };
}
