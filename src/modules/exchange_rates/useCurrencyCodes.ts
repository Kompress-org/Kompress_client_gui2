import { useMemo } from "react";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";

/** The ISO currency codes the server accepts, for a currency picker. */
export function useCurrencyCodes(): string[] {
  const types = useWorkspaceResource(useWorkspaceSession()?.columnTypes, true);
  return useMemo(() => (types?.currency_codes ?? types?.currencyCodes ?? []).map(String), [types]);
}
