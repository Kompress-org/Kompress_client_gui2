import { prefetchProfileMetadata } from "@/records/lib/recordPrefetch";
import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { SelectionRow } from "@/shared/layout/SelectionRow";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { canManage, STRUCT_PROFILE, STRUCT_VALIDATION, type Permission } from "@/auth/authz";
import { useConnection } from "@/connection_management/store";
import { currentGeneration } from "@/connection_management/context";
import { LocalValidatorSettingsPanel } from "@/modules/einvoicing/local_validation/SettingsPanel";
import { profileCreationReview } from "./profileCreationReview";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { confirmDiscardUnsavedChanges, discardUnsavedChanges, preparePageReview } from "@/shared/utils/unsaved";
import { ModuleSettings } from "@/modules/shared/ModuleSettings";
import { TabsContent } from "@/shared/ui/tabs";
import { authApi } from "@/auth/api";
import { workspaceApi } from "@/workspace/api";
import { useAuth } from "@/auth/store";
import { openShownTable, openTableTool, searchShownProfile } from "@/workspace/profile_switch/adminActions";
import { canOpenRecord } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile, workspaceTableName, type WorkspaceSession } from "@/workspace/workspaceCache";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Skeleton } from "@/shared/ui/skeleton";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Input } from "@/shared/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Hint } from "@/shared/ui/hint";
import { Label } from "@/shared/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Database, Table2, Layers, Users, ArrowRight, Globe, Wrench } from "lucide-react";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Placeholder } from "@/shared/layout/Placeholder";
import { RefreshButton } from "@/shared/layout/RefreshButton";

// Port of `web/src/pages/admin/admin/state.rs` + `ui.rs` + `table_definition` overview
// plus `web/src/pages/permissions/common` nav gates. Shows the admin console that
// the TUI and web expose to admin/superadmin: profile scope → tables → columns,
// with system vs user columns, table_kind, global flag, and permission-based actions.

type ProfileView = { label: string; scope: string; tableCount: number; global: boolean };
type TableLink = { table: string; column: string };
type TableView = { name: string; links: TableLink[]; tableKind: ManagedTableKind; global: boolean; ownerProfile: string };
const EMPTY_TABLES: TableView[] = [];

const HIDDEN_KINDS_KEY = "admin:hiddenTableKinds";
const TABLE_KINDS: { kind: ManagedTableKind; labelKey: string; shortKey: string }[] = [
  { kind: ManagedTableKind.Dynamic, labelKey: "table-kind-user", shortKey: "admin-kind-user-short" },
  { kind: ManagedTableKind.SystemEditable, labelKey: "table-kind-system", shortKey: "table-kind-system" },
  { kind: ManagedTableKind.SystemLocked, labelKey: "admin-kind-system-locked", shortKey: "admin-kind-locked-short" },
];

// 1234 -> 1.2k, 15_600_000 -> 15M. Rounds down, so 999_999 never shows as 1000k.
function compactCount(count: number): string {
  const units: [number, string][] = [[1_000_000_000, "B"], [1_000_000, "M"], [1_000, "k"]];
  for (const [unit, suffix] of units) {
    if (count < unit) continue;
    const tenths = Math.floor((count * 10) / unit);
    return `${tenths < 100 ? tenths / 10 : Math.floor(tenths / 10)}${suffix}`;
  }
  return String(count);
}

function storedHiddenKinds(): ManagedTableKind[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(HIDDEN_KINDS_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((value) => {
      try { return [parseManagedTableKind(value)]; } catch { return []; }
    });
  } catch {
    return [];
  }
}
type LinkedTable = { profile: string; table: string; columns: string[] };

function linkedTargets(links: TableLink[]): string[] {
  return Array.from(new Set(links.map((link) => link.table)));
}
type TableStats = { scripts: number; columns: number };
type AdminTab = "general" | "modules" | "invoice-validation";
type ColumnView = { name: string; dataType: string; linkedValue: { table: string; column: string; link: string } | null; nullable: boolean; primaryKey: boolean; quantityLedger: boolean; system: boolean };

function TableCounts({ session, table, stats, countError }: { session: WorkspaceSession | null; table: TableView; stats?: TableStats; countError?: string }) {
  const { ownerProfile, name } = table;
  const resource = useMemo(() => session?.recordCount(ownerProfile, name), [session, ownerProfile, name]);
  const count = useWorkspaceResource(resource);
  const error = count === undefined ? countError : undefined;
  const links = linkedTargets(table.links).length;
  return (
    <span
      className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
      title={error ?? tr("admin-table-counts-title", { rows: count ?? "…", links, scripts: stats?.scripts ?? "–", columns: stats?.columns ?? "–" })}
    >
      <span className={error ? "text-destructive-text" : ""}>{error ? tr("msg-error") : count === undefined ? "…" : compactCount(count)}</span>
      /{links}/{stats?.scripts ?? "–"}/{stats?.columns ?? "–"}
    </span>
  );
}

function columnsForTable(detail: any): ColumnView[] {
  const columns: ColumnView[] = (detail.columns ?? []).map((column: any) => ({
    name: column.name,
    dataType: column.field_type ?? column.fieldType ?? column.data_type ?? column.dataType ?? "text",
    linkedValue: column.linked_value
      ? { table: column.linked_value.source_table ?? "?", column: column.linked_value.source_column, link: column.linked_value.link_column }
      : null,
    nullable: !(column.required ?? false),
    primaryKey: !!(column.primary_key ?? column.primaryKey ?? column.is_primary_key ?? false),
    quantityLedger: !!(column.quantity_ledger ?? column.quantityLedger ?? false),
    system: !!(column.system ?? false),
  }));
  const behaviors: Record<string, any> = detail.column_behaviors ?? detail.columnBehaviors ?? {};
  for (const column of columns) {
    if (behaviors[column.name]?.system) column.system = true;
  }
  return columns;
}

function columnTypeLabel(column: ColumnView): string {
  if (!column.linkedValue) return column.dataType;
  const source = tr("column-linked-value-source", column.linkedValue);
  return column.dataType ? `${source} · ${column.dataType}` : source;
}

export default function AdminPage() {
  const nav = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<AdminTab>(location.state?.tab === "invoice-validation" ? "invoice-validation"
    : location.state?.tab === "modules" ? "modules" : "general");
  const [searchParams] = useSearchParams();
  const auth = useAuth();
  const endpoint = useConnection(state => state.endpoint);
  const manageValidation = auth.authenticated && canManage(auth.permissions, STRUCT_VALIDATION);
  const ws = useWorkspace();
  const [createOpen, setCreateOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileCurrency, setProfileCurrency] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const globalCatalog = useMemo(() => session?.tableCatalog(undefined), [session]);
  const catalog = useWorkspaceResource(globalCatalog);
  const [tableQuery, setTableQuery] = useState("");
  const [profileQuery, setProfileQuery] = useState("");
  const [hiddenKinds, setHiddenKinds] = useState<ManagedTableKind[]>(storedHiddenKinds);
  const [authorization, setAuthorization] = useState<{ session: WorkspaceSession; permissions: Permission[] }>();
  const [refreshing, setRefreshing] = useState(false);
  const [catalogFailure, setCatalogFailure] = useState<{ session: WorkspaceSession; error: string }>();
  const [countFailures, setCountFailures] = useState<{ session: WorkspaceSession; errors: Record<string, string> }>();
  const catalogRequest = useRef(0);
  const tableList = useRef<HTMLDivElement>(null);
  const profileList = useRef<HTMLDivElement>(null);

  const isAdmin = auth.role === "admin" || auth.role === "superadmin";
  const permissions = authorization && authorization.session === session ? authorization.permissions : auth.permissions;
  const has = (object: string, action: string) => isAdmin || permissions.some((perm) => perm.object === object && perm.action === action);
  const caps = {
    canManageTables: has("struct:table", "manage"),
    canManageScripts: has("struct:script", "manage"),
    canManageValidations: has("struct:validation", "manage"),
    canImport: has("data:*", "import"),
    canExport: has("data:*", "export"),
  };
  const sharedScope = workspaceSharedProfile(tree);
  const { profiles, tablesByProfile } = useMemo(() => {
    const scopes = (tree?.profiles ?? []).map((profile) => ({
      label: profile.name,
      scope: profile.name,
      global: false,
      tables: (profile.tables ?? []).filter((table) => !table.global),
    }));
    if (sharedScope) {
      const globalTables = new Map((catalog ?? []).filter((table) => table.global).map((table) => [workspaceTableName(table), table]));
      scopes.unshift({ label: tr("admin-global-label"), scope: sharedScope, global: true, tables: [...globalTables.values()] });
    }
    const profiles: ProfileView[] = [];
    const tablesByProfile: Record<string, TableView[]> = {};
    for (const { label, scope, global, tables } of scopes) {
      if (!scope) continue;
      profiles.push({ label, scope, global, tableCount: tables.length });
      tablesByProfile[scope] = tables.map((table) => ({
        name: workspaceTableName(table),
        links: (table.depends_on ?? table.dependsOn ?? []).map((dependency) => ({
          table: typeof dependency === "string" ? dependency : dependency.table_name ?? dependency.tableName ?? "",
          column: typeof dependency === "string" ? "" : dependency.column_name ?? dependency.columnName ?? "",
        })).filter((link) => link.table),
        tableKind: parseManagedTableKind(table.table_kind ?? table.tableKind),
        global: !!table.global,
        ownerProfile: table.profile_name ?? table.profileName ?? scope,
      }));
    }
    return { profiles, tablesByProfile };
  }, [tree, catalog, sharedScope]);

  const requestedProfile = searchParams.get("profile") ?? "";
  const requestedTable = searchParams.get("table") ?? "";
  // Links can show another profile here. Only choosing one in the list selects it for the whole program.
  const rememberedProfile = ws.selectedProfile || ws.selectedProfileForTable;
  const selectedProfile = profiles.some((profile) => profile.scope === requestedProfile)
    ? requestedProfile
    : profiles.some((profile) => profile.scope === rememberedProfile) ? rememberedProfile : profiles[0]?.scope ?? "";
  const preferredTable = selectedProfile === requestedProfile && requestedTable
    ? requestedTable
    : selectedProfile === ws.selectedProfileForTable ? ws.selectedTable : "";
  const tables = tablesByProfile[selectedProfile] ?? EMPTY_TABLES;
  const selectedTable = (tables.find((table) => table.name === preferredTable) ?? tables[0])?.name;
  const catalogError = catalogFailure && catalogFailure.session === session ? catalogFailure.error : "";
  const loading = !!session && !tree && !catalogError;
  const waitingForGlobal = !!selectedProfile && selectedProfile === sharedScope && catalog === undefined;
  const tablesLoading = waitingForGlobal && !catalogError;

  const detailScope = selectedTable ? selectedProfile : "";
  const detailResource = useMemo(() => detailScope ? session?.profileDetails(detailScope) : undefined, [session, detailScope]);
  const details = useWorkspaceResource(detailResource);
  const [detailsFailure, setDetailsFailure] = useState<{ resource: typeof detailResource; error: string }>();
  const detailsError = detailsFailure?.resource === detailResource ? detailsFailure?.error : undefined;
  const columnsLoading = !!detailResource && details === undefined && !detailsError;
  const showProfileSkeleton = useDeferredLoading(loading);
  const showTablesSkeleton = useDeferredLoading(tablesLoading);
  const showColumnsSkeleton = useDeferredLoading(columnsLoading);
  const tableDetails = useMemo(() => new Map((details?.tables ?? []).map((table) => {
    const columns = columnsForTable(table);
    const stats = { scripts: (table.scripts ?? []).length, columns: columns.filter((column) => !column.system).length };
    return [table.name, { columns, stats }] as const;
  })), [details]);
  const selectedColumns = selectedTable ? tableDetails.get(selectedTable)?.columns : undefined;
  const previousColumns = useRef<{ session: typeof session; columns: NonNullable<typeof selectedColumns> } | undefined>(undefined);
  useEffect(() => {
    if (!columnsLoading) previousColumns.current = selectedColumns?.length ? { session, columns: selectedColumns } : undefined;
  }, [columnsLoading, selectedColumns, session]);
  const columns = selectedColumns ?? (columnsLoading && !showColumnsSkeleton && previousColumns.current?.session === session
    ? previousColumns.current?.columns ?? [] : []);
  const error = catalogError || detailsError;

  const load = useCallback(async (force = false) => {
    if (!session || !globalCatalog) return;
    const request = ++catalogRequest.current;
    const isCurrent = () => request === catalogRequest.current && session.isCurrent();
    setCatalogFailure(undefined);
    const [treeResult, catalogResult] = await Promise.allSettled([
      session.profileTree.fetch({ force }),
      globalCatalog.fetch({ force }),
      force ? authApi.getAuthorization().then((snapshot) => {
        if (isCurrent() && Array.isArray(snapshot?.permissions)) setAuthorization({ session, permissions: snapshot.permissions });
      }).catch(() => {}) : undefined,
    ]);
    if (!isCurrent()) return;
    if (treeResult.status === "rejected" && (force || !session.profileTree.get())) {
      setCatalogFailure({ session, error: translateError(treeResult.reason) });
    } else if (catalogResult.status === "rejected" && (force || !globalCatalog.get())) {
      setCatalogFailure({ session, error: translateError(catalogResult.reason) });
    }
  }, [session, globalCatalog]);

  const loadDetails = useCallback(async (force = false, isActive: () => boolean = () => true) => {
    if (!detailResource || !session) return;
    setDetailsFailure((current) => current?.resource === detailResource ? undefined : current);
    try {
      await detailResource.fetch({ force });
    } catch (cause) {
      if (isActive() && session.isCurrent() && (force || detailResource.get() === undefined)) {
        setDetailsFailure({ resource: detailResource, error: translateError(cause) });
      }
    }
  }, [detailResource, session]);

  const loadRowCounts = useCallback(async (force = false, isActive: () => boolean = () => true) => {
    if (!session) return;
    let next = 0;
    const worker = async () => {
      while (isActive() && session.isCurrent() && next < tables.length) {
        const { ownerProfile, name } = tables[next++];
        const resource = session.recordCount(ownerProfile, name);
        try {
          await resource.fetch({ force });
        } catch (cause) {
          if (isActive() && session.isCurrent() && resource.get() === undefined) {
            const key = JSON.stringify([ownerProfile, name]);
            const error = translateError(cause);
            setCountFailures((current) => ({ session, errors: { ...(current?.session === session ? current.errors : {}), [key]: error } }));
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, tables.length) }, () => worker()));
  }, [session, tables]);

  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all([load(true), loadDetails(true), loadRowCounts(true)]);
    } finally {
      setRefreshing(false);
    }
  }

  const guardCreation = useGuardedAction(session, auth.permissions, tab, createOpen, profileName, profileCurrency);
  async function createProfile() {
    const name = profileName.trim();
    const currency = profileCurrency.trim().toUpperCase();
    if (creating || !createOpen || !name || !session?.isCurrent() || !canManage(auth.permissions, STRUCT_PROFILE)) return;
    const leave = preparePageReview();
    if (leave === "blocked") return;
    await guardCreation(profileCreationReview(tr, name, currency, leave === "dirty"), async () => {
      if (!session.isCurrent()) return;
      setCreating(true);
      setCreateError("");
      try {
        await workspaceApi.createProfile(name, currency || undefined);
        if (!session.isCurrent()) return;
        discardUnsavedChanges(leave === "dirty");
        session.profileTree.invalidate();
        setCreateOpen(false);
        setProfileName("");
        setProfileCurrency("");
        ws.setProfiles([...new Set([...useWorkspace.getState().profiles, name])]);
        nav(`/admin?profile=${encodeURIComponent(name)}`);
        await load(true);
      } catch (cause) {
        setCreateError(translateError(cause));
      } finally {
        setCreating(false);
      }
    });
  }

  useEffect(() => {
    void load();
    return () => { catalogRequest.current += 1; };
  }, [load]);

  useEffect(() => {
    let active = true;
    void loadDetails(false, () => active);
    return () => { active = false; };
  }, [loadDetails]);

  useEffect(() => {
    let active = true;
    void loadRowCounts(false, () => active);
    return () => { active = false; };
  }, [loadRowCounts]);

  useEffect(() => {
    if (!selectedProfile || waitingForGlobal) return;
    const workspace = useWorkspace.getState();
    const table = selectedTable ?? "";
    if (workspace.selectedProfileForTable !== selectedProfile || workspace.selectedTable !== table) {
      workspace.setSelectedTable(table, selectedProfile);
    }
  }, [selectedProfile, selectedTable, waitingForGlobal]);

  useEffect(() => {
    if (!requestedTable || requestedTable !== selectedTable || requestedProfile !== selectedProfile) return;
    const row = tableList.current?.querySelector<HTMLElement>(`[data-admin-table="${CSS.escape(selectedTable)}"]`);
    row?.scrollIntoView({ block: "nearest" });
    row?.focus({ preventScroll: true });
  }, [requestedProfile, requestedTable, selectedProfile, selectedTable]);

  // Bring the selected profile into the profile pane's view, e.g. when opened from a link.
  useEffect(() => {
    if (!selectedProfile) return;
    profileList.current
      ?.querySelector<HTMLElement>(`[data-admin-profile="${CSS.escape(selectedProfile)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedProfile, loading]);

  const userColumns = columns.filter((c) => !c.system);
  const systemColumns = columns.filter((c) => c.system);
  const profileQueryText = profileQuery.trim().toLocaleLowerCase();
  const visibleProfiles = profiles
    .filter((profile) => profile.label.toLocaleLowerCase().includes(profileQueryText) || profile.scope === selectedProfile);
  // Tables pane is as wide as its longest row needs (from all tables, so filtering
  // doesn't make it jump), at most half; Columns gets the rest.
  const longestTableRow = Math.max(0, ...tables.map((table) =>
    table.name.length + (table.ownerProfile !== selectedProfile ? table.ownerProfile.length + 10 : 0)));
  const tablesPaneWidth = `min(max(16rem, calc(${longestTableRow}ch + 10rem)), 50%)`;
  const tableQueryText = tableQuery.trim().toLocaleLowerCase();
  const visibleTables = [...tables]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    .filter((table) => table.name.toLocaleLowerCase().includes(tableQueryText))
    .filter((table) => !hiddenKinds.includes(table.tableKind) || table.name === selectedTable);

  function toggleKind(kind: ManagedTableKind) {
    const next = hiddenKinds.includes(kind) ? hiddenKinds.filter((item) => item !== kind) : [...hiddenKinds, kind];
    setHiddenKinds(next);
    try { localStorage.setItem(HIDDEN_KINDS_KEY, JSON.stringify(next)); } catch {}
  }
  // A link names only a table: it means the profile's own table of that name,
  // otherwise the shared one.
  const linkTargetProfile = (scope: string, table: string) =>
    (tablesByProfile[scope] ?? []).some((candidate) => candidate.name === table) ? scope
      : (tablesByProfile[sharedScope] ?? []).some((candidate) => candidate.name === table) ? sharedScope : scope;
  const groupLinks = (entries: { profile: string; table: string; column: string }[]) => {
    const grouped = new Map<string, LinkedTable>();
    for (const entry of entries) {
      const key = `${entry.profile}\u0000${entry.table}`;
      const current = grouped.get(key) ?? { profile: entry.profile, table: entry.table, columns: [] };
      if (entry.column && !current.columns.includes(entry.column)) current.columns.push(entry.column);
      grouped.set(key, current);
    }
    return Array.from(grouped.values()).sort((a, b) => a.table.localeCompare(b.table, undefined, { sensitivity: "base" }));
  };
  const selectedView = tables.find((table) => table.name === selectedTable);
  const uses = selectedProfile && selectedView
    ? groupLinks(selectedView.links.map((link) => ({ profile: linkTargetProfile(selectedProfile, link.table), table: link.table, column: link.column })))
    : [];
  const usedBy = selectedProfile && selectedView
    ? groupLinks(Object.entries(tablesByProfile).flatMap(([scope, scopeTables]) => scopeTables.flatMap((table) => table.links
      .filter((link) => link.table === selectedView.name && linkTargetProfile(scope, link.table) === selectedProfile)
      .map((link) => ({ profile: scope, table: table.name, column: link.column })))))
    : [];

  function openLinkedTable(linked: LinkedTable) {
    setTableQuery("");
    nav(`/admin?profile=${encodeURIComponent(linked.profile)}&table=${encodeURIComponent(linked.table)}`);
  }

  const shownTable = selectedView && { ownerProfile: selectedView.ownerProfile || selectedProfile, name: selectedView.name };
  const openTool = (route: string) => shownTable && void openTableTool(route, shownTable, nav);

  function linkGroup(label: string, items: LinkedTable[]) {
    return (
      <div className="min-w-0 space-y-1.5 px-3 py-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold">{label}</span>
          <span className="text-muted-foreground">{items.length}</span>
        </div>
        {items.length === 0 ? <div className="text-xs text-muted-foreground">—</div> : (
          <div className="flex flex-wrap gap-1.5">
            {items.map((item) => (
              <Button
                key={`${item.profile}/${item.table}`}
                size="sm"
                variant="outline"
                className="h-7 min-w-0 max-w-full shrink px-2 text-xs"
                title={item.columns.length ? tr("admin-link-via", { columns: item.columns.join(", ") }) : undefined}
                onClick={() => openLinkedTable(item)}
              >
                <span className="min-w-0 truncate">{item.profile === selectedProfile ? item.table : `${item.profile}.${item.table}`}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <SectionSwitcher
        value={tab === "invoice-validation" && !manageValidation ? "general" : tab}
        onSwitch={async (value) => {
          if (tab !== "general" && !await confirmDiscardUnsavedChanges()) return;
          setTab(value);
        }}
        label={tr("nav-admin")}
        className="min-h-0 flex-1"
        sections={[
          { value: "general", label: tr("settings-general") },
          { value: "modules", label: tr("modules-defaults-title"), hidden: !canManage(auth.permissions, STRUCT_PROFILE) },
          { value: "invoice-validation", label: tr("validator-title"), hidden: !manageValidation },
        ]}
      >
        {canManage(auth.permissions, STRUCT_PROFILE) && <TabsContent value="modules" className="min-h-0 overflow-y-auto">
          <ModuleSettings scope={{ kind: "defaults" }} />
        </TabsContent>}
        {manageValidation && <TabsContent value="invoice-validation" className="min-h-0 overflow-y-auto">
          <LocalValidatorSettingsPanel key={JSON.stringify([endpoint, auth.serverId, auth.userId, auth.role, currentGeneration()])} />
        </TabsContent>}
        <TabsContent value="general" className="@container flex min-h-0 flex-col gap-3">
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {loading ? showProfileSkeleton && (
        <Skeleton className="h-[70vh] w-full" />
      ) : (
        <>
        {/* Profiles */}
        <Card className="gap-2 py-3">
            <div className="flex min-w-0 items-center gap-2 px-3 text-sm">
              <Layers className="h-4 w-4 shrink-0" />
              <span className="font-semibold">{tr("admin-profiles")}</span>
              <span className="text-muted-foreground">
                {visibleProfiles.length === profiles.length ? profiles.length : `${visibleProfiles.length}/${profiles.length}`}
              </span>
              <Input
                value={profileQuery}
                onChange={(event) => setProfileQuery(event.target.value)}
                placeholder={tr("gui-filter-profiles")}
                aria-label={tr("gui-filter-profiles")}
                className="ml-auto h-7 w-full max-w-64 min-w-28"
              />
            </div>
            <CardContent className="px-3">
              <Dialog open={createOpen} onOpenChange={(open) => { if (!creating) setCreateOpen(open); }}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{tr("profile-create")}</DialogTitle>
                  </DialogHeader>
                  <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void createProfile(); }}>
                    <div className="space-y-2">
                      <Label htmlFor="new-profile-name" className="flex items-center gap-1.5">{tr("label-profile-name")}<Hint id="profile-create-name-hint" /></Label>
                      <Input id="new-profile-name" value={profileName} onChange={(event) => setProfileName(event.target.value)} required pattern="[a-z][a-z0-9_]*" maxLength={63} disabled={creating} autoFocus />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-profile-currency" className="flex items-center gap-1.5">{tr("builder-accounting-currency")}<Hint id="profile-create-currency-hint" /></Label>
                      <Input id="new-profile-currency" value={profileCurrency} onChange={(event) => setProfileCurrency(event.target.value.toUpperCase())} pattern="[A-Z]{3}" maxLength={3} placeholder="EUR" disabled={creating} />
                    </div>
                    {createError && <ErrorAlert descriptionClassName="break-words whitespace-pre-wrap">{createError}</ErrorAlert>}
                    <DialogFooter>
                      <Button type="button" variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>{tr("common-cancel")}</Button>
                      <Button type="submit" disabled={creating || !profileName.trim()}>{tr(creating ? "msg-working" : "profile-create")}</Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
              <div ref={profileList} className="max-h-60 overflow-y-auto rounded-md border">
                <div className="divide-y">
                  {visibleProfiles.map((p) => (
                    <SelectionRow
                      selected={selectedProfile === p.scope}
                      key={p.scope}
                      data-admin-profile={p.scope}
                      onMouseEnter={() => prefetchProfileMetadata(session, p.scope)}
                      onFocus={() => prefetchProfileMetadata(session, p.scope)}
                      onClick={() => {
                        ws.setSelectedProfile(p.scope);
                        nav(`/admin?profile=${encodeURIComponent(p.scope)}`);
                      }}
                      className="min-w-0 items-center gap-2"
                    >
                      {p.global ? <Globe className="h-4 w-4 text-primary-text shrink-0" /> : <Database className="h-4 w-4 text-muted-foreground shrink-0" />}
                      <span className={`min-w-0 truncate text-sm font-medium ${selectedProfile === p.scope ? "text-primary-text" : ""}`} title={p.label}>
                        {p.label}
                      </span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {p.tableCount}
                        {" "}
                        {tr("msg-tables")}
                      </span>
                    </SelectionRow>
                  ))}
                  {profiles.length === 0 ? (
                    <Placeholder className="p-6">
                      {tr("gui-no-profiles")}
                    </Placeholder>
                  ) : visibleProfiles.length === 0 && (
                    <Placeholder className="p-6">
                      {tr("gui-no-profiles-match")}
                    </Placeholder>
                  )}
                </div>
              </div>
            </CardContent>
        </Card>

        <Card
          className="grid grid-rows-[minmax(20rem,60vh)_minmax(16rem,50vh)] gap-0 py-0 @2xl:grid-cols-[var(--tables-pane-width)_minmax(0,1fr)] @2xl:grid-rows-[minmax(24rem,70vh)]"
          style={{ "--tables-pane-width": tablesPaneWidth } as CSSProperties}
        >
          {/* Tables */}
          <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden py-3">
            <div className="flex min-w-0 items-center gap-2 px-3 text-sm">
              <Table2 className="h-4 w-4 shrink-0" />
              <span className="font-semibold">{tr("admin-tables-heading")}</span>
              {selectedProfile && (
                <span className="text-muted-foreground">
                  {visibleTables.length === tables.length ? tables.length : `${visibleTables.length}/${tables.length}`}
                </span>
              )}
              {selectedProfile && <span className="ml-auto truncate text-xs text-muted-foreground">{tr("admin-table-counts-legend")}</span>}
            </div>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-3">
              {tablesLoading ? showTablesSkeleton && (
                <Skeleton className="min-h-[180px] w-full" />
              ) : !selectedProfile ? (
                <Placeholder className="flex min-h-0 flex-1 items-center justify-center py-0">
                  {tr("gui-select-a-profile-to-browse-its-tables")}
                </Placeholder>
              ) : (
                <>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Input
                    value={tableQuery}
                    onChange={(event) => setTableQuery(event.target.value)}
                    placeholder={tr("gui-filter-tables")}
                    aria-label={tr("gui-filter-tables")}
                    className="h-7 min-w-28 flex-1"
                  />
                  {TABLE_KINDS.map(({ kind, labelKey, shortKey }) => (
                    <Button
                      key={kind}
                      size="sm"
                      reserveBorder
                      variant={hiddenKinds.includes(kind) ? "outline" : "secondary"}
                      className={`h-7 px-2 text-xs ${hiddenKinds.includes(kind) ? "text-muted-foreground line-through" : ""}`}
                      aria-pressed={!hiddenKinds.includes(kind)}
                      title={tr(labelKey)}
                      onClick={() => toggleKind(kind)}
                    >
                      {tr(shortKey)}
                    </Button>
                  ))}
                </div>
                <ScrollArea className="min-h-0 flex-1 rounded-md border">
                  <div ref={tableList} className="divide-y">
                    {visibleTables.map((t) => {
                      const stats = tableDetails.get(t.name)?.stats;
                      const countError = countFailures && countFailures.session === session ? countFailures.errors[JSON.stringify([t.ownerProfile, t.name])] : undefined;
                      return (
                        <SelectionRow
                          selected={selectedTable === t.name}
                          key={t.name}
                          data-admin-table={t.name}
                          onClick={() => nav(`/admin?profile=${encodeURIComponent(selectedProfile)}&table=${encodeURIComponent(t.name)}`)}
                          className="min-w-0 items-center gap-2 py-1.5"
                        >
                          <span className={`min-w-0 flex-1 truncate text-sm font-medium ${selectedTable === t.name ? "text-primary-text" : ""}`} title={t.name}>
                            {t.name}
                          </span>
                          {t.ownerProfile !== selectedProfile && (
                            <Badge variant="outline" className="min-w-0 shrink text-xs" title={t.ownerProfile}>
                              <span className="min-w-0 truncate">{tr("grants-profile-prefix")} {t.ownerProfile}</span>
                            </Badge>
                          )}
                          <TableCounts session={session} table={t} stats={stats} countError={countError} />
                        </SelectionRow>
                      );
                    })}
                    {tables.length === 0 ? (
                      <Placeholder className="p-6">
                        {tr("gui-no-tables-in-this-profile")}
                      </Placeholder>
                    ) : visibleTables.length === 0 && (
                      <Placeholder className="p-6">
                        {tr("gui-no-tables-match")}
                      </Placeholder>
                    )}
                  </div>
                </ScrollArea>
                </>
              )}
            </CardContent>
          </section>

          {/* Columns */}
          <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden border-t py-3 @2xl:border-l @2xl:border-t-0">
            <div className="flex min-w-0 items-center gap-2 px-3 text-sm">
              <Wrench className="h-4 w-4 shrink-0" />
              <span className="font-semibold">{tr("admin-columns")}</span>
              {selectedTable && (
                <span className="truncate text-muted-foreground">
                  {tr("dynamic-length-user-length-2-system", { length: userColumns.length, length_2: systemColumns.length })}
                </span>
              )}
            </div>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-3">
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {showColumnsSkeleton ? (
                  <Skeleton className="min-h-[180px] w-full" />
                ) : !selectedTable ? (
                  <Placeholder>
                    {tr("admin-select-table-inspect")}
                  </Placeholder>
                ) : columnsLoading && columns.length === 0 ? null : columns.length === 0 ? (
                  <Placeholder>
                    {tr("gui-no-columns")}
                  </Placeholder>
                ) : (
                  <>
                    {userColumns.length > 0 && (
                      <div className="flex flex-1 flex-col gap-1.5">
                        {systemColumns.length > 0 && (
                          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {tr("gui-user-columns")}
                          </div>
                        )}
                        <div className="flex-1 divide-y overflow-auto rounded-md border">
                          {userColumns.map((c) => (
                            <div
                              key={c.name}
                              className="flex min-w-0 items-center gap-2 px-2 py-1"
                            >
                              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={c.name}>{c.name}</span>
                              <span
                                className="min-w-0 max-w-[45%] truncate text-xs text-muted-foreground"
                                title={columnTypeLabel(c)}
                              >
                                {columnTypeLabel(c)}
                              </span>
                              <span className="flex min-w-0 shrink flex-wrap justify-end gap-1">
                                {c.primaryKey && (
                                  <Badge variant="secondary" className="text-xs">{tr("gui-pk")}</Badge>
                                )}
                                {!c.nullable && (
                                  <Badge variant="outline" className="text-xs">
                                    {tr("column-flag-required")}
                                  </Badge>
                                )}
                                {c.quantityLedger && (
                                  <Badge variant="outline" className="text-xs">{tr("gui-ledger")}</Badge>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {systemColumns.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {tr("gui-system-columns")}
                        </div>
                        <div className="max-h-[120px] divide-y overflow-auto rounded-md border bg-muted">
                          {systemColumns.map((c) => (
                            <div
                              key={c.name}
                              className="flex min-w-0 flex-wrap items-center gap-2 px-2 py-1.5"
                            >
                              <span className="min-w-0 flex-1 break-words text-sm font-medium">{c.name}</span>
                              <span className="min-w-0 max-w-full break-words text-xs text-muted-foreground">{columnTypeLabel(c)}</span>
                              <Badge variant="secondary" className="text-xs">
                                {tr("column-flag-system")}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {userColumns.length === 0 && systemColumns.length === 0 && (
                      <Placeholder className="py-6 text-xs">
                        {tr("gui-no-columns-to-display")}
                      </Placeholder>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </section>
        </Card>
        </>
      )}

      {!loading && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 [&_button]:h-7 [&_button]:px-2 [&_button]:text-xs max-sm:[&_button]:h-8!">
          <Button size="sm" variant="secondary" disabled={!shownTable || !canOpenRecord(shownTable.ownerProfile, shownTable.name)} onClick={() => shownTable && void openShownTable(shownTable, nav)}>
            {tr("gui-open-record")}
            <ArrowRight />
          </Button>
          <Button size="sm" variant="outline" onClick={() => void searchShownProfile(selectedProfile, nav)}>{tr("nav-search")}</Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!selectedTable || !selectedProfile}
            onClick={() => {
              if (!shownTable) return;
              nav(`/table-settings/data-entry?${new URLSearchParams({ profile: shownTable.ownerProfile, table: shownTable.name })}`);
            }}
          >
            {tr("settings-carry-rules")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !selectedProfile || !caps.canImport} onClick={() => openTool("/import")}>
            <Users />
            {tr("nav-import")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canExport} onClick={() => openTool("/export")}>
            {tr("nav-export")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageTables} onClick={() => openTool("/table-settings")}>
            {tr("nav-design")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageScripts} onClick={() => openTool("/logic")}>
            {tr("gui-logic")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageScripts} onClick={() => openTool("/interactions")}>
            {tr("nav-interactions")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageValidations} onClick={() => openTool("/validation")}>
            {tr("nav-validations")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => nav("/create-table", { state: { profile: selectedProfile } })}>
            {tr("builder-create-table")}
          </Button>
          {canManage(auth.permissions, STRUCT_PROFILE) && (
            <Button size="sm" variant="outline" onClick={() => { setCreateError(""); setCreateOpen(true); }} disabled={creating || loading}>
              {tr("profile-create")}
            </Button>
          )}
          <RefreshButton loading={refreshing} onRefresh={refresh} />
        </div>
      )}

      {!loading && (uses.length > 0 || usedBy.length > 0) && (
        <Card className="grid gap-0 py-0 @xl:grid-cols-2 @xl:divide-x">
          {linkGroup(tr("admin-links-uses"), uses)}
          {linkGroup(tr("admin-links-used-by"), usedBy)}
        </Card>
      )}

        </TabsContent>
      </SectionSwitcher>
    </div>
  );
}
