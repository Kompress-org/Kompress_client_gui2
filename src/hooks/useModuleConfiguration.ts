import { useEffect, useState } from "react";
import { create } from "zustand";
import { api } from "@/api/tauri";
import { translateError } from "@/i18n";
import { canManage, STRUCT_PROFILE } from "@/lib/authz";
import { moduleScopeKey, validModuleScope, type ModuleConfiguration, type ModuleScope } from "@/lib/modules";
import { useAuth, useConnection } from "@/stores/app";

const useModuleRevision = create<{ revision: number; invalidate: () => void }>((set) => ({
  revision: 0,
  invalidate: () => set(({ revision }) => ({ revision: revision + 1 })),
}));

export function invalidateModuleConfiguration() {
  useModuleRevision.getState().invalidate();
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
    if (!canInspect || !valid || connection.status !== "ready") return;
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
    loading: canInspect && valid && (!current || connection.status !== "ready"),
    canInspect,
    refresh: invalidateModuleConfiguration,
    revision,
  };
}
