import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { create } from "zustand";
import { workspaceApi } from "@/workspace/api";
import { tablesApi } from "@/tables/api";
import { recordsApi } from "@/records/api";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { canManage, STRUCT_PROFILE } from "@/auth/authz";
import { clearRecordPrefetch } from "@/records/lib/recordPrefetch";
import { enabledModulesInTree, moduleScopeKey, validModuleScope, type ModuleConfiguration, type ModuleScope } from "@/modules/shared/modules";
import { createWorkspaceCache, workspaceProfileNames, workspaceSharedProfile, type ProfileTree, type WorkspaceResource } from "@/workspace/workspaceCache";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";

const workspaceCache = createWorkspaceCache({
  ...workspaceApi,
  ...tablesApi,
  ...recordsApi,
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
  clearRecordPrefetch();
  workspaceCache.resetWorkspaceCacheIfScopeChanged(scope);
  const session = workspaceCache.getSession();
  let firstTree = true;
  unsubscribeProfileTree = session?.profileTree.subscribe(() => {
    const tree = session.profileTree.get();
    if (!tree) return;
    const workspace = useWorkspace.getState();
    const profiles = workspaceProfileNames(tree);
    workspace.setProfiles(profiles);
    // A default only for someone who starts without a profile, not after theirs was deleted.
    if (firstTree && !workspace.selectedProfile) workspace.setSelectedProfile(profiles[0] ?? workspaceSharedProfile(tree));
    firstTree = false;
  });
}

useAuth.subscribe(syncWorkspaceSession);
useConnection.subscribe(syncWorkspaceSession);
syncWorkspaceSession();

export function useWorkspaceSession() {
  return useSyncExternalStore(workspaceCache.subscribe, workspaceCache.getSession);
}

const subscribeToNothing = () => () => {};
const getNothing = () => undefined;

export function useWorkspaceResource<T>(resource: WorkspaceResource<T> | undefined): T | undefined {
  return useSyncExternalStore(resource?.subscribe ?? subscribeToNothing, resource?.get ?? getNothing);
}

/** Says when the selected profile is gone. It stays selected until the person chooses another. */
export function checkWorkspaceProfile(tree: ProfileTree): Set<string> {
  const profiles = workspaceProfileNames(tree);
  const shared = workspaceSharedProfile(tree);
  const available = new Set([shared, ...profiles].filter(Boolean));
  const profile = useWorkspace.getState().selectedProfile;
  if (profile && !available.has(profile)) toast.warning(tr("profile-missing", { profile }), { id: "profile-missing" });
  return available;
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
