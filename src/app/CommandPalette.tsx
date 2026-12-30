import { recordDocumentRoute } from "@/documents/lib/recordDocuments";
import { registerActions, useKeymapModes } from "@/shared/keybindings/keybindings";
import { translate as tr } from "@/i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { defaultFilter } from "cmdk";
import { useAuth } from "@/auth/store";
import { recordBuffersSettled, useWorkspace } from "@/workspace/store";
import { recordTabLayout } from "@/records/panes/recordTabs";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { moduleNavItems } from "@/app/moduleNav";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { recentRecordsForProfile } from "@/records/lib/recentRecords";
import { tableProfile } from "@/tables/lib/tableTarget";
import { useFinderTables } from "@/tables/finder/useTableFinder";
import { TableLabel } from "@/tables/finder/TableLabel";
import { TableMapAction, useTableMap } from "@/records/recordMap/TableMapAction";
import { matchTable, type FinderEntry } from "@/tables/finder/tableGroups";
import { useQrEnabledTables } from "@/qr_scan/lib/useQrTables";
import { workspaceTableName } from "@/workspace/workspaceCache";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/shared/ui/command";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  House,
  Table2,
  Database,
  Search,
  Files,
  FileText,
  History,
  Printer,
  QrCode,
  FileInput,
  FileOutput,
  ChartNoAxesCombined,
  ShieldCheck,
  LayoutDashboard,
  SlidersHorizontal,
  TableProperties,
  Workflow,
  ListChecks,
  ArrowLeftRight,
  ServerCog,
  CircleAlert,
  Settings,
  BookOpenCheck,
  Sparkles,
  Clock,
  Layers,
} from "lucide-react";
import {
  canManage,
  canOpenPermissions,
  canOpenAccounting,
  canReadExchangeRates,
  canListInternalErrors,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_VALIDATION,
} from "@/auth/authz";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { commandLineLabel, typedCommandValue, useCommandLine } from "@/shared/keybindings/commandLine";
import { useAiHelper } from "@/ai_helper/store";
import { CursorZoomCommandGroup } from "@/cursor_zoom";

type Entry = { label: string; to: string; icon: any; needPerm?: (p: { object: string; action: string }[]) => boolean };

const tableValue = (entry: FinderEntry) => `table ${entry.name} ${entry.profile}`;

type CommandPaletteProps = {
  shortcutDisabled?: boolean;
};

export function CommandPalette({ shortcutDisabled = false }: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const commandLine = useCommandLine(open);
  const triggerSlotRef = useRef<HTMLDivElement>(null);
  const triggerMeasureRef = useRef<HTMLButtonElement>(null);
  const [compactTrigger, setCompactTrigger] = useState(false);

  useLayoutEffect(() => {
    const slot = triggerSlotRef.current;
    const measureButton = triggerMeasureRef.current;
    if (!slot || !measureButton) return;
    const actions = slot.parentElement;
    const topbar = slot.closest<HTMLElement>('[data-slot="topbar"]');
    if (!actions || !topbar) return;
    // Wrappers with `display: contents` take no room of their own; their children are laid out in their place.
    const laidOut = (parent: Element): Element[] => Array.from(parent.children)
      .flatMap((child) => getComputedStyle(child).display === "contents" ? laidOut(child) : [child]);
    const measure = () => {
      const required = Math.ceil(measureButton.getBoundingClientRect().width);
      const barStyle = getComputedStyle(topbar);
      const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
      // On phones the selectors wrap onto a full-width row of their own and do not share the trigger's row.
      const row = laidOut(topbar).filter((child) => getComputedStyle(child).flexBasis !== "100%");
      let available = topbar.clientWidth - parseFloat(barStyle.paddingLeft) - parseFloat(barStyle.paddingRight)
        - parseFloat(barStyle.columnGap) * (row.length - 1);
      for (const child of row) {
        if (child === slot) continue;
        if (child === actions) {
          const items = laidOut(actions);
          available -= parseFloat(getComputedStyle(actions).columnGap) * (items.length - 1);
          for (const item of items) {
            if (item !== slot) available -= item.getBoundingClientRect().width;
          }
          continue;
        }
        available -= child.getAttribute("data-slot") === "topbar-breadcrumbs"
          ? Math.min(8 * rootSize, topbar.clientWidth * 0.2)
          : child.getBoundingClientRect().width;
      }
      setCompactTrigger(available < required);
    };
    const observer = new ResizeObserver(measure);
    const attach = () => {
      observer.disconnect();
      observer.observe(topbar);
      observer.observe(measureButton);
      for (const child of laidOut(actions)) {
        if (child !== slot) observer.observe(child);
      }
      measure();
    };
    const phoneQuery = window.matchMedia("(max-width: 39.99rem)");
    phoneQuery.addEventListener("change", attach);
    attach();
    return () => {
      phoneQuery.removeEventListener("change", attach);
      observer.disconnect();
    };
  }, []);
  useKeymapModes(["palette", "command"], open, { text: true });
  const location = useLocation();
  const nav = useNavigate();
  const permissions = useAuth((state) => state.permissions);
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const activeBuffer = ws.activeRecordBufferKey;
  const role = useAuth((state) => state.role);
  const selectedProfile = ws.selectedProfile;
  const { openTableMap, tableMap } = useTableMap(selectedProfile, open);
  const catalog = useMemo(() => (selectedProfile ? session?.tableCatalog(selectedProfile) : undefined), [session, selectedProfile]);
  const catalogTables = useWorkspaceResource(catalog);

  useEffect(() => {
    if (open && catalog) void catalog.fetch().catch(() => {});
  }, [open, catalog]);

  useEffect(() => {
    if (shortcutDisabled) setOpen(false);
  }, [shortcutDisabled]);

  useEffect(() => {
    if (shortcutDisabled) return;
    const openPalette = () => setOpen(true);
    return registerActions(location.pathname !== "/record" || !activeBuffer ? { enter_command_mode: openPalette } : {});
  }, [shortcutDisabled, location.pathname, activeBuffer]);

  const openTabs = selectedProfile
    ? recordTabLayout(ws).buffers.filter((buffer) => buffer.profile === selectedProfile)
    : [];

  const visibleRecentRecords = useMemo(
    () => recentRecordsForProfile(ws.recentRecords, selectedProfile),
    [ws.recentRecords, selectedProfile],
  );

  const profileTables = useMemo(() => {
    if (!catalogTables || !selectedProfile) return [];
    const seen = new Set<string>();
    const list: FinderEntry[] = [];
    for (const table of catalogTables) {
      if (parseManagedTableKind(table.table_kind ?? table.tableKind) === ManagedTableKind.SystemLocked) continue;
      const name = workspaceTableName(table);
      if (!name || seen.has(name)) continue;
      const resolution = tableProfile(table, selectedProfile);
      if (resolution.conflict || resolution.malformed) continue;
      seen.add(name);
      list.push({ name, profile: resolution.profile, table });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [catalogTables, selectedProfile]);
  const finderTables = useFinderTables(profileTables, open);
  const tableByValue = useMemo(() => new Map(finderTables.map((table) => [tableValue(table.entry), table])), [finderTables]);

  function filterCommands(value: string, search: string, keywords?: string[]): number {
    const score = defaultFilter(value, search, keywords);
    const table = tableByValue.get(value);
    const match = table && matchTable(table, search);
    return match ? Math.max(score, [0.9, 0.5, 0.1][match.rank]) : score;
  }

  const qrEnabledTables = useQrEnabledTables(selectedProfile);

  const activeRecord = openTabs.find((buffer) => buffer.key === activeBuffer);
  const printRoute = activeRecord?.id && !activeRecord.version && activeRecord.table === ws.selectedTable
    ? recordDocumentRoute(activeRecord.profile, activeRecord.table, String(activeRecord.id))
    : "/documents?lookup=1";

  const core: Entry[] = [
    { label: tr("msg-home"), to: "/home", icon: House },
    { label: tr("msg-tables-3"), to: "/tables", icon: Table2 },
    { label: tr("msg-record-2"), to: "/record", icon: Database },
    { label: tr("msg-search"), to: "/record?search=1", icon: Search },
    ...(qrEnabledTables.length > 0 ? [{ label: tr("nav-qr-scan"), to: "/qr-scan", icon: QrCode }] : []),
    { label: tr("msg-documents"), to: "/documents", icon: Files },
    { label: tr("msg-history"), to: "/history", icon: History },
    { label: tr("msg-print"), to: printRoute, icon: Printer },
    { label: tr("msg-settings"), to: "/settings", icon: Settings },
  ];

  const sharedPages = (section: "data" | "management") => moduleNavItems(section, tree, selectedProfile)
    .filter(item => item.sharedProfile).map(item => ({ ...item, label: tr(item.labelKey) }));
  const data: Entry[] = [
    ...sharedPages("data"),
    { label: tr("nav-accounting"), to: "/accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
    { label: tr("msg-import-csv"), to: "/import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
    { label: tr("msg-export-csv"), to: "/export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
    { label: tr("msg-analytics"), to: "/analytics", icon: ChartNoAxesCombined },
  ];

  const manage: Entry[] = [
    ...sharedPages("management"),
    { label: tr("msg-admin"), to: "/admin", icon: LayoutDashboard },
    { label: tr("msg-permissions"), to: "/permissions", icon: ShieldCheck, needPerm: (p) => role === "superadmin" || canOpenPermissions(p) },
    { label: tr("nav-document-templates"), to: "/documents?section=templates", icon: FileText, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("msg-design"), to: "/table-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("nav-profile-settings"), to: "/profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
    { label: tr("msg-create-table"), to: "/create-table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
    { label: tr("msg-table-logic"), to: "/logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
    { label: tr("msg-validations"), to: "/validation", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
    { label: tr("msg-exchange-rates"), to: "/exchange-rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
    { label: tr("nav-keybindings"), to: "/diagnostics/keybindings", icon: CircleAlert },
    { label: tr("nav-errors"), to: "/errors", icon: CircleAlert, needPerm: () => canListInternalErrors(role) },
    { label: tr("nav-server"), to: "/server", icon: ServerCog },
  ];

  const filtered = (list: Entry[]) => list.filter((e) => !e.needPerm || e.needPerm(permissions));

  const dataVisible = filtered(data);
  const manageVisible = filtered(manage);

  const go = async (to: string) => {
    const stayingOnRecords = location.pathname === "/record" && (to === "/record" || to === "/record?search=1");
    if (!stayingOnRecords && !await confirmDiscardUnsavedChanges()) return;
    setOpen(false);
    nav(to);
  };

  const openBufferTab = async (key: string) => {
    if (location.pathname !== "/record" && !await confirmDiscardUnsavedChanges()) return;
    setOpen(false);
    ws.activateRecordBuffer(key);
    await recordBuffersSettled();
    nav("/record");
  };

  const openTable = async (tableProfileName: string, tableName: string) => {
    if (location.pathname !== "/record" && !await confirmDiscardUnsavedChanges()) return;
    setOpen(false);
    ws.openRecordBuffer(tableProfileName, tableName);
    await recordBuffersSettled();
    nav("/record");
  };

  const openRecent = async (profileName: string, tableName: string, id: string, version?: string) => {
    if (location.pathname !== "/record" && !await confirmDiscardUnsavedChanges()) return;
    setOpen(false);
    ws.openExactRecord(profileName, tableName, id, version);
    await recordBuffersSettled();
    nav("/record");
  };

  return (
    <>
      <div ref={triggerSlotRef} className="relative flex shrink-0">
        <Button
          ref={triggerMeasureRef}
          variant="outline"
          size="sm"
          tabIndex={-1}
          aria-hidden="true"
          className="invisible pointer-events-none absolute w-max font-normal"
        >
          <Search />
          <span>{tr("gui-search-commands")}</span>
        </Button>
        <Button
          variant="outline"
          size={compactTrigger ? "icon-sm" : "sm"}
          onClick={() => setOpen(true)}
          className="font-normal text-muted-foreground"
          aria-label={tr("gui-open-command-palette")}
        >
          <Search />
          {!compactTrigger && <>
            <span>{tr("gui-search-commands")}</span>
          </>}
        </Button>
      </div>
      <CommandDialog open={open} onOpenChange={setOpen} showCloseButton={false}
        commandProps={{ value: commandLine.selection, onValueChange: commandLine.setSelection, filter: filterCommands }}>
        <CommandInput placeholder={tr("omnibar-placeholder")} value={commandLine.input} onValueChange={commandLine.changeInput} />
        {commandLine.message && <div className="px-3 py-2 text-sm text-muted-foreground" role="status">{commandLine.message}</div>}
        <CommandList>
          {commandLine.action ? (
            <CommandGroup forceMount value="typed-command">
              <CommandItem forceMount value={typedCommandValue} onSelect={() => {
                switch (commandLine.action?.kind) {
                  case "print": void go(printRoute); break;
                  case "keybindings": void go("/diagnostics/keybindings"); break;
                  default: commandLine.setMessage(tr("msg-command-not-available-here"));
                }
              }}>
                <span>{commandLineLabel(commandLine.action)}</span>
                <span className="text-muted-foreground">{commandLine.input}</span>
              </CommandItem>
            </CommandGroup>
          ) : <CommandEmpty>{tr("gui-no-results-try-tables-or-settings")}</CommandEmpty>}

          {openTabs.length > 0 && (
            <>
              <CommandGroup heading={tr("omnibar-open-tabs")}>
                {openTabs.map((buffer) => {
                  const idLabel = buffer.id ? `#${buffer.id}` : tr("record-grid-new-row");
                  const value = `tab ${buffer.table} ${buffer.id ?? ""} ${buffer.label ?? ""} ${buffer.profile} ${buffer.key}`;
                  return (
                    <CommandItem key={`tab:${buffer.key}`} value={value} onSelect={() => void openBufferTab(buffer.key)}>
                      <Layers />
                      <span className="min-w-0 flex-1 truncate">
                        {buffer.table}
                        {" · "}
                        {buffer.label ? `${buffer.label} (${idLabel})` : idLabel}
                      </span>
                      {buffer.dirty && <Badge variant="outline" className="text-xs text-warning-text">{tr("record-buffer-unsaved")}</Badge>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}

          {profileTables.length > 0 && (
            <>
              <CommandGroup heading={tr("omnibar-tables")}>
                {finderTables.map((table) => {
                  const { entry, group } = table;
                  // cmdk removes the option when filtered. Hide its sibling action with it.
                  return <div key={`table:${entry.profile}:${entry.name}`} className="hidden items-center has-[>.table-option]:flex">
                    <CommandItem
                      className="table-option min-w-0 flex-1"
                      value={tableValue(entry)}
                      onSelect={() => void openTable(entry.profile, entry.name)}
                    >
                      <Table2 />
                      <span className="min-w-0 flex-1 truncate"><TableLabel name={entry.name} column={matchTable(table, commandLine.input)?.column} /></span>
                      <span className="text-xs text-muted-foreground">{group.kind === "other" ? entry.profile : group.label}</span>
                    </CommandItem>
                    <TableMapAction profile={entry.profile} table={entry.name} onOpen={openTableMap} className="size-8" />
                  </div>;
                })}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}

          {visibleRecentRecords.length > 0 && (
            <>
              <CommandGroup heading={tr("omnibar-recent-records")}>
                {visibleRecentRecords.map((target) => {
                  const key = `${target.profile}:${target.table}:${target.id}:${target.version ?? "cur"}`;
                  const value = `recent ${target.label ?? ""} ${target.table} #${target.id} ${target.profile}`;
                  return (
                    <CommandItem
                      key={`recent:${key}`}
                      value={value}
                      onSelect={() => void openRecent(target.profile, target.table, target.id, target.version)}
                    >
                      <Clock />
                      <span className="min-w-0 flex-1 truncate">
                        {target.label ? `${target.label} · ${target.table} #${target.id}` : `${target.table} #${target.id}`}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {target.version ? `v${target.version}` : target.profile}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandSeparator />
            </>
          )}

          <CommandGroup heading={tr("ui-go")}>
            {core.map((e) => (
              <CommandItem key={e.to} onSelect={() => go(e.to)}>
                <e.icon />
                {e.label}
              </CommandItem>
            ))}
          </CommandGroup>
          {dataVisible.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={tr("nav-data-reports")}>
                {dataVisible.map((e) => (
                  <CommandItem key={e.to} onSelect={() => go(e.to)}>
                    <e.icon />
                    {e.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          {manageVisible.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={tr("nav-management")}>
                {manageVisible.map((e) => (
                  <CommandItem key={e.to} onSelect={() => go(e.to)}>
                    <e.icon />
                    {e.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          <CommandSeparator />
          <CommandGroup heading={tr("settings-tab-account")}>
            <CommandItem onSelect={() => go("/settings")}>
              <Settings />
              {" "}
              {tr("nav-settings")}
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading={tr("ai-helper-title")}>
            <CommandItem onSelect={() => {
              setOpen(false);
              useAiHelper.getState().setOpen(true);
            }}>
              <Sparkles />
              {tr("ai-helper-open")}
            </CommandItem>
          </CommandGroup>
          <CursorZoomCommandGroup onSelect={() => setOpen(false)} />
        </CommandList>
      </CommandDialog>
      {tableMap}
    </>
  );
}
