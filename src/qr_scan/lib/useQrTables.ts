import { useEffect, useMemo } from "react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { parseTableQrInputConfig, type TableQrInputConfig } from "@/qr_scan/lib/qrTableConfig";
import { tableProfile } from "@/tables/lib/tableTarget";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceTableName, type WorkspaceTable } from "@/workspace/workspaceCache";

export type QrEnabledTableEntry = {
  name: string;
  profile: string;
  config: TableQrInputConfig;
  raw: WorkspaceTable;
};

/**
 * Returns the tables in `profile` that the server has marked QR-enabled and
 * that the signed-in user is permitted to insert rows into.
 */
export function useQrEnabledTables(profile: string): QrEnabledTableEntry[] {
  const auth = useAuth();
  const session = useWorkspaceSession();
  const catalog = useMemo(() => (profile ? session?.tableCatalog(profile) : undefined), [session, profile]);
  const catalogTables = useWorkspaceResource(catalog);

  useEffect(() => {
    if (!catalog) return;
    void catalog.fetch().catch(() => {});
  }, [catalog]);

  return useMemo(() => {
    if (!profile || !catalogTables) return [];
    const seen = new Set<string>();
    const result: QrEnabledTableEntry[] = [];
    for (const table of catalogTables) {
      const config = parseTableQrInputConfig(table);
      if (!config.enabled) continue;
      const name = workspaceTableName(table);
      if (!name || seen.has(name)) continue;
      const resolution = tableProfile(table, profile);
      if (resolution.conflict || resolution.malformed) continue;
      if (!permitsTable(auth.permissions, resolution.profile, name, "insert")) continue;
      seen.add(name);
      result.push({ name, profile: resolution.profile, config, raw: table });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [auth.permissions, catalogTables, profile]);
}

/**
 * Looks up the server-configured QR input config for one specific table.
 */
export function useTableQrInputConfig(profile: string, table: string): TableQrInputConfig {
  const session = useWorkspaceSession();
  const catalog = useMemo(() => (profile ? session?.tableCatalog(profile) : undefined), [session, profile]);
  const catalogTables = useWorkspaceResource(catalog);

  useEffect(() => {
    if (!catalog) return;
    void catalog.fetch().catch(() => {});
  }, [catalog]);

  return useMemo(() => {
    if (!catalogTables || !table) return { enabled: false, field_mappings: [] };
    const found = catalogTables.find((entry) => workspaceTableName(entry) === table);
    return parseTableQrInputConfig(found);
  }, [catalogTables, table]);
}
