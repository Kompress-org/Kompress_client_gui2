import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/api/tauri";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { returnFocusToKeymap } from "@/lib/keybindings";
import { translateError, useTranslation } from "@/i18n";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { useWorkspace } from "@/stores/app";

type TableOption = { value: string; name: string; profile: string };

export function TableSelector() {
  const { t } = useTranslation();
  const location = useLocation();
  const profile = useWorkspace((state) => state.selectedProfile);
  const selectedTable = useWorkspace((state) => state.selectedTable);
  const selectedProfile = useWorkspace((state) => state.selectedProfileForTable);
  const [catalog, setCatalog] = useState<{ profile: string; options: TableOption[] }>({ profile: "", options: [] });
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    if (!profile) { setLoading(false); return; }
    setLoading(true);
    try {
      const result = await api.getTableCatalog(profile);
      if (current !== request.current) return;
      const options: TableOption[] = (result.tables ?? result ?? []).map((table: any) => {
        const name = String(table.name ?? table.table_name ?? table.id ?? "");
        const resolution = tableProfile(table, profile);
        if (resolution.conflict || resolution.malformed) throw new Error(profileMetadataError(name, resolution));
        return { name, profile: resolution.profile, value: JSON.stringify([resolution.profile, name]) };
      }).filter((table: TableOption) => table.name);
      setCatalog({ profile, options });
    } catch (cause) {
      if (current === request.current) {
        setCatalog({ profile, options: [] });
        toast.error(translateError(cause));
      }
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);

  const options = catalog.profile === profile ? catalog.options : [];
  const selected = options.find((table) => table.name === selectedTable && table.profile === selectedProfile);

  return <Select
    value={selected?.value ?? "none"}
    disabled={!profile || (loading && options.length === 0)}
    onOpenChange={(open) => { if (open) void load(); }}
    onValueChange={async (value) => {
      const table = options.find((option) => option.value === value);
      if (value !== "none" && !table) return;
      if (!await confirmDiscardUnsavedChanges() || useWorkspace.getState().selectedProfile !== profile) return;
      const workspace = useWorkspace.getState();
      workspace.setSelectedTable(table?.name ?? "", table?.profile ?? "");
      if (table && location.pathname === "/record") {
        workspace.openRecordBuffer(table.profile, table.name);
      }
    }}
  >
    <SelectTrigger size="sm" className="w-max min-w-0 max-w-[min(16rem,20vw)] shrink [&_[data-slot=select-value]]:truncate" aria-label={t("td-choose-table")} title={selected?.name ?? t("gui-no-table-selected")}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent position="popper" align="end" className="max-w-[calc(100vw-2rem)]" onCloseAutoFocus={returnFocusToKeymap}>
      <SelectItem value="none">{t("gui-no-table-selected")}</SelectItem>
      {options.map((table) => <SelectItem key={table.value} value={table.value}>{table.name}</SelectItem>)}
    </SelectContent>
  </Select>;
}
