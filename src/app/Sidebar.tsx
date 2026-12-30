import { useCustomEshopAvailability } from "@/modules/eshop/useCustomEshopAvailability";
import { NavLink, useLocation, useMatch, useNavigate } from "react-router-dom";
import { initials } from "@/shared/utils/utils";
import { useAuth } from "@/auth/store";
import { recordBuffersSettled, useWorkspace, workspaceOwnerKey } from "@/workspace/store";
import { usePinnedTables } from "@/workspace/usePinnedTables";
import { useTableFinder } from "@/tables/finder/useTableFinder";
import { TableLabel } from "@/tables/finder/TableLabel";
import { TableMapAction, useTableMap, type OpenTableMap } from "@/records/recordMap/TableMapAction";
import type { FinderEntry } from "@/tables/finder/tableGroups";
import { ActiveConnection } from "@/connection_management/ActiveConnection";
import { appApi, type NavFacts } from "@/app/api";
import { useSignOut } from "@/auth/useSignOut";
import type { Availability } from "@/shared/api/transport";
import { useModuleTree, useModuleConfiguration, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { useQrEnabledTables } from "@/qr_scan/lib/useQrTables";
import { moduleNavItems, type NavItem } from "@/app/moduleNav";
import { setGuideNavigation, type GuideNavItem } from "@/app/guideContext";
import { HiddenChip, type HiddenEntry } from "@/shared/layout/HiddenChip";
import { moduleScope } from "@/modules/shared/modules";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { ProfileSelector } from "@/workspace/ProfileSelector";
import {
  Sidebar as SidebarRoot, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarRail, useSidebar,
} from "@/shared/ui/sidebar";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import {
  House, Table2, Database, FileInput, FileOutput, Files, FileText, History, QrCode,
  ShieldCheck, SlidersHorizontal, TableProperties, Workflow, ListChecks, MessageSquareWarning, ChartNoAxesCombined, ServerCog, CircleAlert,
  Settings, LogOut, ChevronDown, ChevronRight, ChevronsUpDown, LayoutDashboard, Plus, Star,
} from "lucide-react";
import { memo, useCallback, useEffect, useState, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  canManage,
  canOpenPermissions,
  canTransferAnything,
  STRUCT_SCRIPT,
  STRUCT_TABLE,
  STRUCT_PROFILE,
  STRUCT_VALIDATION,
} from "@/auth/authz";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useTranslation } from "@/i18n";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { tableProfile } from "@/tables/lib/tableTarget";
import { workspaceTableName, type WorkspaceTable } from "@/workspace/workspaceCache";
import { prefetchTableOpen } from "@/records/lib/recordPrefetch";

const primary: NavItem[] = [
  { to: "/home", labelKey: "nav-home", icon: House },
  {
    to: "/record", labelKey: "nav-record", icon: Database,
    settingsTo: ({ table, profile }) => table && profile ? `/table-settings/data-entry?${new URLSearchParams({ profile, table })}` : null,
  },
];

const tools: NavItem[] = [
  { to: "/qr-scan", labelKey: "nav-qr-scan", icon: QrCode },
  { to: "/documents", labelKey: "nav-documents", icon: Files },
  { to: "/history", labelKey: "nav-history", icon: History },
];

const accountantTools: NavItem[] = [
  { to: "/import", labelKey: "nav-import", icon: FileInput, needPerm: (p) => canTransferAnything(p, "import") },
  { to: "/export", labelKey: "nav-export", icon: FileOutput, needPerm: (p) => canTransferAnything(p, "export") },
  { to: "/analytics", labelKey: "nav-analytics", icon: ChartNoAxesCombined },
];

const diagnostics: NavItem[] = [
  { to: "/diagnostics/keybindings", labelKey: "nav-keybindings", icon: CircleAlert },
];

const admin: NavItem[] = [
  { to: "/admin", labelKey: "nav-admin", icon: LayoutDashboard },
  { to: "/permissions", labelKey: "nav-permissions", icon: ShieldCheck, needPerm: canOpenPermissions },
  { to: "/documents?section=templates", labelKey: "nav-document-templates", icon: FileText, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/table-settings", labelKey: "nav-design", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/profile-settings", labelKey: "nav-profile-settings", icon: SlidersHorizontal, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
  { to: "/create-table", labelKey: "nav-create-table", icon: TableProperties, needPerm: (p) => canManage(p, STRUCT_TABLE) },
  { to: "/logic", labelKey: "nav-table-logic", icon: Workflow, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
  { to: "/interactions", labelKey: "nav-interactions", icon: MessageSquareWarning, needPerm: (p) => canManage(p, STRUCT_SCRIPT) },
  { to: "/validation", labelKey: "nav-validations", icon: ListChecks, needPerm: (p) => canManage(p, STRUCT_VALIDATION) },
  { to: "/errors", labelKey: "nav-errors", icon: CircleAlert },
  { to: "/server", labelKey: "nav-server", icon: ServerCog },
];

function isLockedSidebarTable(table: WorkspaceTable): boolean {
  return parseManagedTableKind(table.table_kind ?? table.tableKind) === ManagedTableKind.SystemLocked;
}

function PendingCompanies({ count }: { count: number }) {
  const { t } = useTranslation();
  const label = t("registry-review-count", { count });
  return (
    <span className="ml-auto shrink-0 rounded-full bg-warning px-1.5 text-xs font-medium tabular-nums text-warning-foreground" title={label}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function NavRow({ item, onNavigate, pendingCompanies = 0 }: { item: NavItem; onNavigate: () => void; pendingCompanies?: number }) {
  const ws = useWorkspace(useShallow((state) => ({
    selectedTable: state.selectedTable,
    selectedProfileForTable: state.selectedProfileForTable,
  })));
  const nav = useNavigate();
  const location = useLocation();
  const [pathname, search] = item.to.split("?");
  const pathMatch = !!useMatch({ path: pathname, end: false });
  const isActive = search
    ? pathMatch && location.search === `?${search}`
    : pathMatch && !(pathname === "/documents" && location.search.includes("section=templates"));
  const disabled = !!item.needTable && !ws.selectedTable;
  const Icon = item.icon;
  const { t } = useTranslation();
  const label = t(item.labelKey);
  const settingsTo = item.settingsTo?.({ table: ws.selectedTable, profile: ws.selectedProfileForTable });

  return (
    <SidebarMenuItem className="flex items-center gap-0.5">
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={label}
        aria-disabled={disabled || undefined}
        className="min-w-0 flex-1"
      >
        <NavLink
          to={item.to}
          tabIndex={disabled ? -1 : undefined}
          onClick={async (event) => {
            event.preventDefault();
            if (disabled) return;
            if ((item.to !== "/record" || location.pathname !== "/record") && !await confirmDiscardUnsavedChanges()) return;
            nav(item.to);
            onNavigate();
          }}
        >
          <Icon />
          <span className="truncate">{label}</span>
          {pendingCompanies > 0 && <PendingCompanies count={pendingCompanies} />}
        </NavLink>
      </SidebarMenuButton>
      {item.settingsTo && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          disabled={disabled || !settingsTo}
          aria-label={t("nav-item-settings", { item: label })}
          title={t("nav-item-settings", { item: label })}
          onClick={async () => {
            if (settingsTo && await confirmDiscardUnsavedChanges()) {
              nav(settingsTo);
              onNavigate();
            }
          }}
        >
          <Settings />
        </Button>
      )}
    </SidebarMenuItem>
  );
}

function NavSection({ label, storageKey, items, hidden = [], onNavigate, pendingCompanies = 0 }: {
  pendingCompanies?: number;
  label: string;
  storageKey: string;
  items: NavItem[];
  hidden?: HiddenEntry[];
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === null || saved === "true";
    } catch {
      return true;
    }
  });

  if (items.length === 0 && !hidden.some((entry) => entry.availability.state !== "ready")) return null;

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        try { localStorage.setItem(storageKey, String(next)); } catch {}
      }}
      className="group/collapsible shrink-0"
    >
      <SidebarGroup className="py-1">
        <SidebarGroupLabel asChild className="h-7">
          <CollapsibleTrigger>
            {label}
            {!open && pendingCompanies > 0 && <PendingCompanies count={pendingCompanies} />}
            <ChevronDown className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-180" />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {items.map((item) => (
                <NavRow key={item.to} item={item} onNavigate={onNavigate} pendingCompanies={item.to === "/server" ? pendingCompanies : 0} />
              ))}
            </SidebarMenu>
            <HiddenChip entries={hidden} />
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}

type SidebarTableEntry = {
  name: string;
  profile: string;
};

// A hidden action takes no width, so the name of the table can use the whole row.
const ROW_ACTION = "w-0 overflow-hidden opacity-0 group-hover/table-row:w-6 group-hover/table-row:opacity-100 focus-visible:w-6 focus-visible:opacity-100 max-md:w-6 max-md:opacity-100 [@media(pointer:coarse)]:w-6 [@media(pointer:coarse)]:opacity-100";

const SidebarTableRow = memo(function SidebarTableRow({ entry, grouped, column, isActive, pinnedNow, openTable, openTableMap, warmTable, toggle, t }: {
  entry: SidebarTableEntry;
  grouped: boolean;
  column?: string;
  isActive: boolean;
  pinnedNow: boolean;
  openTable: (entry: SidebarTableEntry, newRecord: boolean) => Promise<void>;
  openTableMap: OpenTableMap;
  warmTable: (entry: SidebarTableEntry) => void;
  toggle: (table: string) => void;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  return (
    <SidebarMenuItem className={`group/table-row flex items-center gap-0.5 ${grouped ? "pl-6 group-data-[collapsible=icon]:pl-0" : ""}`}>
      <SidebarMenuButton
        isActive={isActive}
        tooltip={entry.name}
        title={entry.name}
        className={`min-w-0 flex-1 ${column ? "h-auto min-h-8" : ""}`}
        onMouseEnter={() => warmTable(entry)}
        onClick={() => void openTable(entry, false)}
      >
        <Table2 className={grouped ? "hidden group-data-[collapsible=icon]:block" : ""} />
        <span className={column ? "break-words whitespace-normal!" : "truncate"}><TableLabel name={entry.name} column={column} /></span>
      </SidebarMenuButton>
      <TableMapAction profile={entry.profile} table={entry.name} onOpen={openTableMap} className="group-data-[collapsible=icon]:hidden" />
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className={`shrink-0 text-sidebar-foreground transition-opacity hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${pinnedNow ? "text-warning-text" : ROW_ACTION}`}
        aria-label={t(pinnedNow ? "nav-unpin-table" : "nav-pin-table", { table: entry.name })}
        title={t(pinnedNow ? "nav-unpin-table" : "nav-pin-table", { table: entry.name })}
        aria-pressed={pinnedNow}
        onClick={(event) => {
          event.stopPropagation();
          toggle(entry.name);
        }}
      >
        <Star className={`size-3.5 ${pinnedNow ? "fill-current" : ""}`} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className={`shrink-0 text-sidebar-foreground transition-opacity hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${ROW_ACTION}`}
        aria-label={t("nav-new-record-in-table", { table: entry.name })}
        title={t("nav-new-record-in-table", { table: entry.name })}
        onClick={() => void openTable(entry, true)}
      >
        <Plus className="size-3.5" />
      </Button>
    </SidebarMenuItem>
  );
});

function SidebarTablesSection({ onNavigate }: { onNavigate: () => void }) {
  const auth = useAuth();
  const ws = useWorkspace(useShallow((state) => ({
    selectedProfile: state.selectedProfile,
    selectedTable: state.selectedTable,
    selectedProfileForTable: state.selectedProfileForTable,
    openRecordBuffer: state.openRecordBuffer,
  })));
  const nav = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const session = useWorkspaceSession();
  const profile = ws.selectedProfile;
  const owner = workspaceOwnerKey(auth.serverId, auth.userId);
  const { pinned, isPinned, toggle, reconcile } = usePinnedTables(owner, profile);
  const catalog = useMemo(() => (profile ? session?.tableCatalog(profile) : undefined), [session, profile]);
  const catalogTables = useWorkspaceResource(catalog);
  const [filter, setFilter] = useState("");
  const [tablesOpen, setTablesOpen] = useState(() => {
    try {
      const saved = localStorage.getItem("ui:sidebarTablesOpen");
      return saved === null || saved === "true";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!catalog) return;
    void catalog.fetch().catch(() => {});
  }, [catalog]);

  const entries = useMemo((): FinderEntry[] => {
    if (!catalogTables || !profile) return [];
    const seen = new Set<string>();
    const list: FinderEntry[] = [];
    for (const table of catalogTables) {
      if (isLockedSidebarTable(table)) continue;
      const name = workspaceTableName(table);
      if (!name || seen.has(name)) continue;
      const resolution = tableProfile(table, profile);
      if (resolution.conflict || resolution.malformed) continue;
      seen.add(name);
      list.push({ name, profile: resolution.profile, table });
    }
    return list;
  }, [catalogTables, profile]);

  useEffect(() => {
    if (!catalogTables || !profile) return;
    reconcile(new Set(entries.map((entry) => entry.name)));
  }, [catalogTables, entries, profile, reconcile]);

  const entryByName = useMemo(() => new Map(entries.map((entry) => [entry.name, entry])), [entries]);
  const pinnedEntries = useMemo(
    () => pinned.map((name) => entryByName.get(name) ?? { name, profile }).filter((entry) => entry.name && entry.profile),
    [entryByName, pinned, profile],
  );
  const { rows, searching, toggle: toggleGroup } = useTableFinder("sidebar", entries, filter);
  const { openTableMap, tableMap } = useTableMap(profile);

  const onRecordPage = location.pathname === "/record";
  const onTablesPage = location.pathname === "/tables";

  const openTable = useCallback(async (entry: SidebarTableEntry, newRecord = false) => {
    if (!entry.profile || !entry.name) return;
    if (!onRecordPage && !await confirmDiscardUnsavedChanges()) return;
    ws.openRecordBuffer(entry.profile, entry.name, newRecord);
    await recordBuffersSettled();
    nav("/record");
    onNavigate();
  }, [onRecordPage, ws.openRecordBuffer, nav, onNavigate]);

  const warmTable = useCallback((entry: SidebarTableEntry) => {
    prefetchTableOpen(session, entry.profile, entry.profile === "global" ? profile || "global" : entry.profile, entry.name);
  }, [session, profile]);

  if (!profile) {
    return (
      <SidebarGroup className="shrink-0 py-1">
        <SidebarGroupContent>
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={onTablesPage}
                tooltip={t("nav-tables")}
                onClick={async () => {
                  if (await confirmDiscardUnsavedChanges()) {
                    nav("/tables");
                    onNavigate();
                  }
                }}
              >
                <Table2 />
                <span>{t("nav-tables")}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  return (
    <>
      {tableMap}
      {pinnedEntries.length > 0 && (
        <SidebarGroup className="shrink-0 py-1">
          <SidebarGroupLabel className="h-7 gap-1.5">
            <Star className="size-3.5 fill-current text-warning-text" />
            <span>{t("nav-pinned-tables")}</span>
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {pinnedEntries.map((entry) => {
                const isActive = onRecordPage && ws.selectedTable === entry.name && ws.selectedProfileForTable === entry.profile;
                return (
                  <SidebarMenuItem key={`pinned:${entry.profile}:${entry.name}`} className="group/table-row flex items-center gap-0.5">
                    <SidebarMenuButton
                      isActive={isActive}
                      tooltip={entry.name}
                      title={entry.name}
                      className="min-w-0 flex-1"
                      onMouseEnter={() => warmTable(entry)}
                      onClick={() => void openTable(entry, false)}
                    >
                      <Table2 />
                      <span className="truncate">{entry.name}</span>
                    </SidebarMenuButton>
                    {entryByName.has(entry.name) && (
                      <TableMapAction profile={entry.profile} table={entry.name} onOpen={openTableMap} className="group-data-[collapsible=icon]:hidden" />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className={`shrink-0 text-sidebar-foreground transition-opacity hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${ROW_ACTION}`}
                      aria-label={t("nav-new-record-in-table", { table: entry.name })}
                      title={t("nav-new-record-in-table", { table: entry.name })}
                      onClick={() => void openTable(entry, true)}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      )}

      <Collapsible
        open={tablesOpen}
        onOpenChange={(next) => {
          setTablesOpen(next);
          try { localStorage.setItem("ui:sidebarTablesOpen", String(next)); } catch {}
        }}
        className="group/collapsible shrink-0"
      >
        <SidebarGroup className="py-1">
          <SidebarGroupLabel asChild className="h-7">
            <CollapsibleTrigger>
              {t("nav-tables")}
              <ChevronDown className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-180" />
            </CollapsibleTrigger>
          </SidebarGroupLabel>
          <CollapsibleContent>
            <SidebarGroupContent className="space-y-1">
              {entries.length > 5 && (
                <div className="px-2 pt-0.5 pb-1">
                  <Input
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    placeholder={t("nav-sidebar-filter-tables")}
                    aria-label={t("nav-sidebar-filter-tables")}
                    className="h-7 text-xs"
                  />
                </div>
              )}
              <SidebarMenu className="gap-0.5">
                {rows.map((row) => {
                  if (row.kind === "group") {
                    return (
                      <SidebarMenuItem key={row.key}>
                        <SidebarMenuButton
                          tooltip={row.group.label}
                          aria-expanded={row.open}
                          disabled={searching}
                          className="font-medium disabled:opacity-100"
                          onClick={() => toggleGroup(row)}
                        >
                          <ChevronRight className={`transition-transform ${row.open ? "rotate-90" : ""}`} />
                          <span className="min-w-0 flex-1 truncate">{row.group.label}</span>
                          <span className="text-xs font-normal text-muted-foreground tabular-nums">{row.count}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  }
                  const { entry } = row.table;
                  const isActive = onRecordPage && ws.selectedTable === entry.name && ws.selectedProfileForTable === entry.profile;
                  return (
                    <SidebarTableRow
                      key={row.key}
                      entry={entry}
                      grouped={row.grouped}
                      column={row.match.column}
                      isActive={isActive}
                      pinnedNow={isPinned(entry.name)}
                      openTable={openTable}
                      openTableMap={openTableMap}
                      warmTable={warmTable}
                      toggle={toggle}
                      t={t}
                    />
                  );
                })}
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={onTablesPage}
                    tooltip={t("nav-all-tables")}
                    className="text-muted-foreground"
                    onClick={async () => {
                      if (await confirmDiscardUnsavedChanges()) {
                        nav("/tables");
                        onNavigate();
                      }
                    }}
                  >
                    <TableProperties />
                    <span>{t("nav-all-tables")}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </CollapsibleContent>
        </SidebarGroup>
      </Collapsible>
    </>
  );
}

export function Sidebar({ pendingCompanies }: { pendingCompanies?: number }) {
  const auth = useAuth();
  const signOut = useSignOut();
  const { setOpenMobile, isMobile } = useSidebar();
  const onClose = useCallback(() => setOpenMobile(false), [setOpenMobile]);
  const ws = useWorkspace(useShallow((state) => ({
    selectedProfile: state.selectedProfile,
    setSelectedProfile: state.setSelectedProfile,
    setSelectedTable: state.setSelectedTable,
    setTables: state.setTables,
  })));
  const nav = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const customEshopAvailable = useCustomEshopAvailability();
  const tree = useModuleTree(ws.selectedProfile);
  const qrEnabledTables = useQrEnabledTables(ws.selectedProfile);
  const visibleTools = useMemo(
    () => tools.filter((item) => item.to !== "/qr-scan" || qrEnabledTables.length > 0),
    [qrEnabledTables.length],
  );
  // Only profile managers learn which modules the server offers; others see no module they cannot be offered.
  const offeredModules = useModuleConfiguration(moduleScope(ws.selectedProfile)).configuration?.available_modules;
  const canManageProfile = canManage(auth.permissions, STRUCT_PROFILE);
  const candidates = useMemo(() => {
    const permitted = (item: NavItem) => !item.needPerm || (item.to === "/permissions" && auth.role === "superadmin") || item.needPerm(auth.permissions);
    const entry = (section: "data" | "management", item: NavItem, moduleEnabled: boolean | null) => ({ section, item, facts: { permitted: permitted(item), moduleEnabled } satisfies NavFacts });
    const modules = (section: "data" | "management") => moduleNavItems(section, tree, ws.selectedProfile, offeredModules)
      .map((item) => entry(section, item, item.enabled));
    return [
      ...modules("data"),
      ...accountantTools.map((item) => entry("data", item, null)),
      ...admin.filter((item) => !item.superadmin || auth.role === "superadmin").map((item) => entry("management", item, null)),
      ...modules("management"),
    ].filter((candidate) => candidate.item.to !== "/eshop" || customEshopAvailable);
  }, [auth.permissions, auth.role, customEshopAvailable, tree, ws.selectedProfile, offeredModules]);
  // Keyed by route, so entries keep their place while a changed fact is being decided.
  const [availability, setAvailability] = useState<ReadonlyMap<string, Availability>>(new Map());
  useEffect(() => {
    let cancelled = false;
    void appApi.navAvailability(candidates.map((candidate) => candidate.facts), canManageProfile)
      .then((result) => { if (!cancelled) setAvailability(new Map(candidates.map((candidate, index) => [candidate.item.to, result[index]]))); });
    return () => { cancelled = true; };
  }, [candidates, canManageProfile]);
  const navSection = (section: "data" | "management") => {
    const rows = candidates.flatMap((candidate) => {
      const decided = availability.get(candidate.item.to);
      return candidate.section === section && decided ? [{ ...candidate, availability: decided }] : [];
    });
    return {
      items: rows.filter((row) => row.availability.state === "ready").map((row) => row.item),
      hidden: rows.map((row) => ({ label: t(row.item.labelKey), availability: row.availability })),
    };
  };
  const dataSection = navSection("data");
  const managementSection = navSection("management");

  useEffect(() => {
    const ready: Availability = { state: "ready" };
    const workspaceLabel = t("nav-workspace");
    const dataLabel = t("nav-data-reports");
    const diagnosticsLabel = t("nav-diagnostics");
    const managementLabel = t("nav-management");
    const entries: GuideNavItem[] = [
      ...primary.map((item) => ({ path: item.to, label: t(item.labelKey), availability: ready })),
      { path: "/tables", label: t("nav-all-tables"), availability: ready },
      ...visibleTools.map((item) => ({ path: item.to, label: t(item.labelKey), section: workspaceLabel, availability: ready })),
      ...candidates.flatMap((candidate) => {
        const decided = availability.get(candidate.item.to);
        if (!decided) return [];
        const section = candidate.section === "data" ? dataLabel : managementLabel;
        return [{ path: candidate.item.to, label: t(candidate.item.labelKey), section, availability: decided }];
      }),
      ...diagnostics.map((item) => ({ path: item.to, label: t(item.labelKey), section: diagnosticsLabel, availability: ready })),
      { path: "/settings", label: t("nav-settings"), availability: ready },
    ];
    setGuideNavigation(entries);
  }, [candidates, availability, visibleTools, t]);
  useEffect(() => () => setGuideNavigation([]), []);

  return (
    <SidebarRoot variant="sidebar">
      <SidebarHeader className="gap-1.5 border-b py-2.5">
        <SidebarGroupLabel className="h-5 px-2">{t("analytics-profile")}</SidebarGroupLabel>
        <div className="flex min-w-0 items-center px-2">
          <ProfileSelector fullWidth />
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-1 overflow-x-hidden py-1">
        <SidebarGroup className="shrink-0 py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {primary.map((item) => <NavRow key={item.to} item={item} onNavigate={onClose} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarTablesSection onNavigate={onClose} />
        <NavSection label={t("nav-workspace")} storageKey="ui:sidebarMoreOpen" items={visibleTools} onNavigate={onClose} />
        <NavSection label={t("nav-data-reports")} storageKey="ui:sidebarDataOpen" items={dataSection.items} hidden={dataSection.hidden} onNavigate={onClose} />
        <NavSection label={t("nav-diagnostics")} storageKey="ui:sidebarDiagnosticsOpen" items={diagnostics} onNavigate={onClose} />
        <NavSection label={t("nav-management")} storageKey="ui:sidebarManagementOpen" items={managementSection.items} hidden={managementSection.hidden} pendingCompanies={pendingCompanies} onNavigate={onClose} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  aria-label={t("nav-account-menu", { username: auth.username })}
                >
                  <Avatar className="size-8 shrink-0 rounded-lg">
                    <AvatarFallback className="rounded-lg">{initials(auth.username)}</AvatarFallback>
                  </Avatar>
                  <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{auth.username}</span>
                    <span className="truncate text-xs">{auth.role}</span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? "bottom" : "right"} align="end" sideOffset={4} className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg">
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                    <Avatar className="size-8 shrink-0 rounded-lg">
                      <AvatarFallback className="rounded-lg">{initials(auth.username)}</AvatarFallback>
                    </Avatar>
                    <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">{auth.username}</span>
                      <span className="truncate text-xs">{auth.role}</span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    if (location.pathname !== "/settings" && await confirmDiscardUnsavedChanges()) {
                      nav("/settings");
                      onClose();
                    }
                  }}
                >
                  <Settings />
                  {t("nav-settings")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    if (location.pathname !== "/settings" || location.search !== "?tab=connection") {
                      if (!await confirmDiscardUnsavedChanges()) return;
                      nav("/settings?tab=connection");
                    }
                    onClose();
                  }}
                >
                  <ActiveConnection />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => void signOut(() => {
                    ws.setSelectedProfile("");
                    ws.setSelectedTable("", "");
                    ws.setTables([]);
                    nav("/login");
                    onClose();
                  })}
                >
                  <LogOut />
                  {t("nav-sign-out")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </SidebarRoot>
  );
}
