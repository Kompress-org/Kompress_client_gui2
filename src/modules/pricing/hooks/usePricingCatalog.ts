import { useEffect, useState } from "react";
import { pricingApi } from "@/modules/pricing/api";
import { useAuth } from "@/auth/store";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { useConnection } from "@/connection_management/store";
import { translateError } from "@/i18n";
import type { PricingCatalogTable } from "@/modules/pricing/lib/pricing";

export function usePricingCatalog(profile: string, enabled: boolean) {
  const auth = useAuth();
  const connection = useConnection();
  // The record of a profile the person left stays open but hidden. Tauri refuses its requests, so it asks again on return.
  const inScope = useWorkspace((state) => inActiveProfile(profile, state.selectedProfile));
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([auth.serverId, auth.userId, connection.endpoint, connection.status, profile, enabled, revision]);
  const [state, setState] = useState<{ key: string; tables: PricingCatalogTable[]; error: string }>({ key: "", tables: [], error: "" });
  useEffect(() => {
    if (!enabled || !inScope) return;
    let cancelled = false;
    void pricingApi.getPricingCatalog(profile).then((tables) => {
      if (!cancelled) setState({ key, tables, error: "" });
    }).catch((error) => {
      if (!cancelled) setState({ key, tables: [], error: translateError(error) });
    });
    return () => { cancelled = true; };
  }, [key, inScope]);
  const current = key === state.key;
  return { tables: current ? state.tables : [], error: current ? state.error : "",
    loading: enabled && !!profile && !current, refresh: () => setRevision((value) => value + 1) };
}
