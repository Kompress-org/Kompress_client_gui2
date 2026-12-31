import { prefetchTableMetadata, prefetchTableOpen } from "@/records/lib/recordPrefetch";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { returnFocusToKeymap } from "@/shared/keybindings/keybindings";
import { translateError, useTranslation } from "@/i18n";
import { tableProfile, profileMetadataError } from "@/tables/lib/tableTarget";
import { useTableFinder } from "@/tables/finder/useTableFinder";
import { TableLabel } from "@/tables/finder/TableLabel";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { isTableKindVisible, tableKindOf, toggleTableKindByKey, useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import type { FinderEntry } from "@/tables/finder/tableGroups";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { workspaceTableName } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";
import type { ManagedTableKind } from "@/shared/utils/protocolEnums";

type TableOption = FinderEntry & { value: string; kind: ManagedTableKind };

const NO_TABLE = "none";
const coarsePointer = () => window.matchMedia("(pointer: coarse)").matches;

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
        return { name, profile: resolution.profile, table, value: JSON.stringify([resolution.profile, name]), kind: tableKindOf(table) };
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

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState("");
  const hiddenKinds = useTableKindFilter((state) => state.hidden);
  const listed = useMemo(() => options.filter((table) => isTableKindVisible(table.kind, !!table.table.global, hiddenKinds,
    table.name === selectedTable && table.profile === selectedProfile)), [options, hiddenKinds, selectedTable, selectedProfile]);
  const { rows, searching, toggle } = useTableFinder("selector", listed, query);
  const selected = options.find((table) => table.name === selectedTable && table.profile === selectedProfile);

  function prefetch(table: TableOption) {
    const metadataProfile = table.profile === "global" ? profile || table.profile : table.profile;
    const warm = location.pathname === "/record" ? prefetchTableOpen : prefetchTableMetadata;
    warm(session, table.profile, metadataProfile, table.name);
  }

  async function choose(table?: TableOption) {
    setOpen(false);
    if (table?.value === selected?.value) return;
    if (!await confirmDiscardUnsavedChanges() || !session?.isCurrent() || useWorkspace.getState().selectedProfile !== profile) return;
    const workspace = useWorkspace.getState();
    workspace.setSelectedTable(table?.name ?? "", table?.profile ?? "");
    if (table && location.pathname === "/record") {
      workspace.openRecordBuffer(table.profile, table.name);
    }
  }

  return <Popover open={open} onOpenChange={(next) => {
    setOpen(next);
    if (!next) return;
    setQuery("");
    setHighlighted(selected?.value ?? NO_TABLE);
    void load(true);
    if (profile) void session?.profileDetails(profile).fetch().catch(() => {});
  }}>
    <PopoverTrigger asChild>
      <Button type="button" variant="outline" size="sm" role="combobox" aria-expanded={open} aria-label={t("td-choose-table")}
        title={selected?.name ?? t("gui-no-table-selected")} disabled={!catalog || (tables === undefined && failedCatalog !== catalog)}
        className="w-max min-w-0 max-w-[min(16rem,20vw)] shrink justify-between font-normal max-sm:w-auto max-sm:max-w-none max-sm:flex-1">
        <span className="truncate">{selected?.name ?? t("gui-no-table-selected")}</span>
        <ChevronDown className="text-muted-foreground" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-0" onCloseAutoFocus={returnFocusToKeymap}
      // A touch keyboard would cover the tables, so touch screens focus the search only on tap.
      onOpenAutoFocus={coarsePointer() ? (event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); } : undefined}>
      <Command shouldFilter={false} value={highlighted} onValueChange={(value) => {
        setHighlighted(value);
        const table = options.find((option) => option.value === value);
        if (table) prefetch(table);
      }}>
        <CommandInput listMode="picker" placeholder={t("nav-sidebar-filter-tables")} enterKeyHint="search" value={query} onValueChange={setQuery}
          onKeyDown={(event) => { toggleTableKindByKey(event); }} />
        <TableKindFilter shortcuts className="border-b p-1.5" />
        <CommandList className="max-h-[min(26rem,60vh)] p-1">
          <CommandEmpty>{t("gui-no-tables-match")}</CommandEmpty>
          {!searching && <CommandItem value={NO_TABLE} onSelect={() => void choose()}>{t("gui-no-table-selected")}</CommandItem>}
          {rows.map((row) => {
            if (row.kind === "table") {
              const { entry } = row.table;
              return <CommandItem key={row.key} value={entry.value} aria-current={entry.value === selected?.value}
                className={`aria-[current=true]:font-medium ${row.grouped ? "pl-8" : ""}`} onSelect={() => void choose(entry)}>
                <span className="min-w-0 flex-1 break-words"><TableLabel name={entry.name} column={row.match.column} /></span>
              </CommandItem>;
            }
            const heading = <>
              <ChevronRight className={`transition-transform ${row.open ? "rotate-90" : ""}`} />
              <span className="min-w-0 flex-1 truncate">{row.group.label}</span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">{row.count}</span>
            </>;
            // While searching the headings only label the results, so Enter picks the first table.
            return searching
              ? <div key={row.key} className="flex items-center gap-2 px-2 py-1.5 text-sm font-medium [&_svg]:size-4">{heading}</div>
              : <CommandItem key={row.key} value={`group ${row.key}`} className="font-medium" aria-expanded={row.open}
                onSelect={() => toggle(row)}>{heading}</CommandItem>;
          })}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}
