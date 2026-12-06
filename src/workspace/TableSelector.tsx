import { prefetchTableMetadata, prefetchTableOpen } from "@/records/lib/recordPrefetch";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { returnFocusToKeymap } from "@/shared/keybindings/keybindings";
import { translateError, useTranslation } from "@/i18n";
import { tableProfile, profileMetadataError } from "@/tables/lib/tableTarget";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { workspaceTableName } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";

type TableOption = { value: string; name: string; profile: string };

export function TableSelector() {
  const { t } = useTranslation();
  const location = useLocation();
  const profile = useWorkspace((state) => state.selectedProfile);
  const selectedTable = useWorkspace((state) => state.selectedTable);
  const selectedProfile = useWorkspace((state) => state.selectedProfileForTable);
  const session = useWorkspaceSession();
  const catalog = useMemo(() => profile ? session?.tableCatalog(profile) : undefined, [session, profile]);
  const tables = useWorkspaceResource(catalog);
  const [failedCatalog, setFailedCatalog] = useState<typeof catalog>();

  const load = useCallback(async (force = false) => {
    if (!catalog || !session) return;
    try {
      await catalog.fetch({ force });
    } catch (cause) {
      if (session.isCurrent() && useWorkspace.getState().selectedProfile === profile && catalog.get() === undefined) {
        setFailedCatalog(catalog);
        toast.error(translateError(cause));
      }
    }
  }, [catalog, session, profile]);

  const { options, error } = useMemo(() => {
    try {
      const options: TableOption[] = (tables ?? []).map((table) => {
        const name = workspaceTableName(table);
        const resolution = tableProfile(table, profile);
        if (resolution.conflict || resolution.malformed) throw new Error(profileMetadataError(name, resolution));
        return { name, profile: resolution.profile, value: JSON.stringify([resolution.profile, name]) };
      }).filter((table) => table.name);
      return { options, error: undefined };
    } catch (cause) {
      return { options: [], error: translateError(cause) };
    }
  }, [tables, profile]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const selected = options.find((table) => table.name === selectedTable && table.profile === selectedProfile);

  function prefetch(table: TableOption) {
    const metadataProfile = table.profile === "global" ? profile || table.profile : table.profile;
    const warm = location.pathname === "/record" ? prefetchTableOpen : prefetchTableMetadata;
    warm(session, table.profile, metadataProfile, table.name);
  }

  return <Select
    value={selected?.value ?? "none"}
    disabled={!catalog || (tables === undefined && failedCatalog !== catalog)}
    onOpenChange={(open) => {
      if (!open) return;
      void load(true);
      if (profile) void session?.profileDetails(profile).fetch().catch(() => {});
    }}
    onValueChange={async (value) => {
      const table = options.find((option) => option.value === value);
      if (value !== "none" && !table) return;
      if (!await confirmDiscardUnsavedChanges() || !session?.isCurrent() || useWorkspace.getState().selectedProfile !== profile) return;
      const workspace = useWorkspace.getState();
      workspace.setSelectedTable(table?.name ?? "", table?.profile ?? "");
      if (table && location.pathname === "/record") {
        workspace.openRecordBuffer(table.profile, table.name);
      }
    }}
  >
    <SelectTrigger size="sm" className="w-max min-w-0 max-w-[min(16rem,20vw)] shrink max-sm:w-auto max-sm:max-w-none max-sm:flex-1 [&_[data-slot=select-value]]:truncate" aria-label={t("td-choose-table")} title={selected?.name ?? t("gui-no-table-selected")}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent position="popper" align="end" className="max-w-[calc(100vw-2rem)]" onCloseAutoFocus={returnFocusToKeymap}>
      <SelectItem value="none">{t("gui-no-table-selected")}</SelectItem>
      {options.map((table) => {
        const warm = () => prefetch(table);
        return <SelectItem key={table.value} value={table.value} onPointerMove={warm} onFocus={warm}>{table.name}</SelectItem>;
      })}
    </SelectContent>
  </Select>;
}
