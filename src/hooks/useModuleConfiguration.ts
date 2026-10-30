import { useEffect, useState } from "react";
import { create } from "zustand";
import { api } from "@/api/tauri";
import { translateError } from "@/i18n";
import { canManage, STRUCT_PROFILE } from "@/lib/authz";
import { enabledModulesInTree, moduleScopeKey, validModuleScope, type ModuleConfiguration, type ModuleScope } from "@/lib/modules";
import { useAuth, useConnection } from "@/stores/app";

const useModuleRevision = create<{ revision: number; invalidate: () => void }>((set) => ({
  revision: 0,
  invalidate: () => set(({ revision }) => ({ revision: revision + 1 })),
}));

export function invalidateModuleConfiguration() {
  useModuleRevision.getState().invalidate();
}

const NO_MODULES: string[] = [];

// Readable by every role, unlike useModuleConfiguration. Empty until the server
// has answered, so a module never shows up before it is known to be enabled.
export function useEnabledModules(profile: string): string[] {
  const auth = useAuth();
  const connection = useConnection();
  const revision = useModuleRevision((state) => state.revision);
  const key = JSON.stringify([auth.serverId, auth.username, auth.authenticated, connection.endpoint, connection.status, profile, revision]);
  const [state, setState] = useState<{ key: string; modules: string[] }>({ key: "", modules: NO_MODULES });
  useEffect(() => {
    if (!auth.authenticated || !profile) return;
    let cancelled = false;
    void api.getProfileTree().then((tree) => {
      if (!cancelled) setState({ key, modules: enabledModulesInTree(tree, profile) });
    }).catch(() => {
      if (!cancelled) setState({ key, modules: NO_MODULES });
    });
    return () => { cancelled = true; };
  }, [key]);
  return state.key === key ? state.modules : NO_MODULES;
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
    void api.getModuleConfiguration(scope).then((configuration) => {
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
