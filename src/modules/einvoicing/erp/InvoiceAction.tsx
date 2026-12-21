import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { translate as tr } from "@/i18n";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceTableName } from "@/workspace/workspaceCache";
import { useAuth } from "@/auth/store";
import { canCreateInvoice } from "./permissions";
import { useWorkspace } from "@/workspace/store";
import { invoiceTable } from "./setup";
import { invoiceSourcesApi } from "./api";

export function InvoiceAction({ profile, table, record, disabled, open }: {
  profile: string; table: string; record: string; disabled: boolean; open: (path: string) => void;
}) {
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const revision = useWorkspace(s => s.recordDataRevision);
  const permitted = useAuth(s => canCreateInvoice(s.permissions, profile));
  const local = tree?.profiles?.find(p => p.name === profile)?.tables?.filter(t => !t.global).map(workspaceTableName);
  const installed = permitted && local?.includes(invoiceTable) && local.includes(table);
  const [mapped, setMapped] = useState(false);
  useEffect(() => {
    let current = true;
    setMapped(false);
    if (installed) void invoiceSourcesApi.list(profile).then(mappings => {
      if (current) setMapped(mappings.has(table));
    }).catch(() => {});
    return () => { current = false; };
  }, [profile, table, installed, session, revision]);
  if (!installed || !mapped) return null;
  return <Button type="button" size="sm" variant="outline" className="h-7" disabled={disabled}
    onClick={() => open("/einvoicing?" + new URLSearchParams({ profile, source: table, record }))}>
    {tr("erp-action")}
  </Button>;
}
