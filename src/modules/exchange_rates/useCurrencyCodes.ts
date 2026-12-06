import { useEffect, useMemo } from "react";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";

/** The ISO currency codes the server accepts, for a currency picker. */
export function useCurrencyCodes(): string[] {
  const session = useWorkspaceSession();
  const types = useWorkspaceResource(session?.columnTypes);
  useEffect(() => {
    void session?.columnTypes.fetch().catch(() => {});
  }, [session]);
  return useMemo(() => (types?.currency_codes ?? types?.currencyCodes ?? []).map(String), [types]);
}
