import { useEffect, useState } from "react";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree } from "@/workspace/useModuleConfiguration";
import { connectApi, type Connection } from "./api";

const NONE: Connection[] = [];

/** The connections of the open year that `keep` picks. Empty until they are read, and when they cannot be. Pass a stable `keep`. */
export function useYearConnections(active: boolean, keep: (connection: Connection) => boolean): Connection[] {
  const year = useWorkspace((state) => state.selectedProfile);
  const schemaRevision = useWorkspace((state) => state.schemaRevision);
  const tree = useModuleTree(year);
  const enabled = active && !!tree && enabledModulesInTree(tree, year).includes("connect_tables");
  const [result, setResult] = useState<{ year: string; connections: Connection[] }>();
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void connectApi.list(year).then(({ connections }) => {
      if (current) setResult({ year, connections: connections.filter(keep) });
    }, () => { if (current) setResult(undefined); });
    return () => { current = false; };
  }, [enabled, year, schemaRevision, keep]);
  return enabled && result?.year === year ? result.connections : NONE;
}
