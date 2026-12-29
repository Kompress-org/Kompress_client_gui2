import { useEffect, useState } from "react";
import { connectApi } from "@/modules/connect_tables/api";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { useModuleTree } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { einvoicingApi } from "../api";
import { invoiceSetup } from "../postman/setup";
import { followsToInvoices, invoiceReviewRoute } from "./review";

export function useInvoiceSource(profile: string, table: string, record: string, includeOrders = false) {
  const tree = useModuleTree(profile);
  const shared = workspaceSharedProfile(tree);
  const enabled = !!tree && !!shared && enabledModulesInTree(tree, shared).includes("einvoicing");
  const connected = includeOrders && !!tree && profile !== shared && enabledModulesInTree(tree, profile).includes("connect_tables");
  const key = JSON.stringify([shared, profile, table, record, connected]);
  const [result, setResult] = useState<{ key: string; route?: string; unavailable?: boolean }>();
  const lookup = enabled && !!table && !!record && (profile === shared || connected);

  useEffect(() => {
    if (!lookup) return;
    let active = true;
    setResult(undefined);
    void Promise.all([
      einvoicingApi.einvoicingChannels(shared),
      einvoicingApi.xmlMappings(shared),
      connected ? connectApi.list(profile) : undefined,
    ]).then(([channels, mappings, definitions]) => {
      if (!active) return;
      const setup = invoiceSetup(channels);
      const root = mappings.find(item => item.name === setup?.mapping)?.table_name;
      const exact = profile === shared && table === root;
      const follows = definitions && root && followsToInvoices(definitions.connections, profile, table, root);
      setResult({ key, unavailable: !root, route: exact ? invoiceReviewRoute("", { profile, table, record })
        : follows ? invoiceReviewRoute(profile) : undefined });
    }).catch(() => {
      if (active) setResult({ key, unavailable: true });
    });
    return () => { active = false; };
  }, [key, lookup, shared, connected, profile, table, record]);

  return { enabled, shared, pending: !!profile && (!tree || lookup && result?.key !== key),
    browse: lookup && result?.key === key && result.unavailable ? invoiceReviewRoute(connected ? profile : "") : undefined,
    route: lookup && result?.key === key ? result.route : undefined };
}
