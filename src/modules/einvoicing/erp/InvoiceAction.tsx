import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { translate as tr } from "@/i18n";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceTableName } from "@/workspace/workspaceCache";
import { mappingTable } from "./setup";
import { savedMappings } from "./sources";

export function InvoiceAction({ profile, table, record, disabled, open }: {
  profile: string; table: string; record: string; disabled: boolean; open: (path: string) => void;
}) {
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const installed = tree?.profiles?.find(p => p.name === profile)?.tables?.some(t => workspaceTableName(t) === mappingTable);
  const [mapped, setMapped] = useState(false);
  useEffect(() => {
    let current = true;
    setMapped(false);
    if (installed) void savedMappings(profile).then(all => {
      if (current) setMapped(all.has(table));
    }).catch(() => {});
    return () => { current = false; };
  }, [profile, table, installed, session]);
  if (!mapped) return null;
  return <Button type="button" size="sm" variant="outline" className="h-7" disabled={disabled}
    onClick={() => open("/einvoicing?" + new URLSearchParams({ profile, source: table, record }))}>
    {tr("erp-action")}
  </Button>;
}
