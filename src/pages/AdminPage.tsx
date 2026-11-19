import { SelectionRow } from "@/components/layout/SelectionRow";
import { ManagedTableKind, parseManagedTableKind } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { canManage, STRUCT_PROFILE } from "@/lib/authz";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { ModuleSettings } from "@/components/modules/ModuleSettings";
import { TabsContent } from "@/components/ui/tabs";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Database, Table2, Layers, Users, ArrowRight, Globe, Wrench } from "lucide-react";
import { uiText } from "@/lib/uiText";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { Placeholder } from "@/components/layout/Placeholder";
import { RefreshButton } from "@/components/layout/RefreshButton";

// Port of `web/src/pages/admin/admin/state.rs` + `ui.rs` + `table_definition` overview
// plus `web/src/pages/permissions/common` nav gates. Shows the admin console that
// the TUI and web expose to admin/superadmin: profile scope → tables → columns,
// with system vs user columns, table_kind, global flag, and permission-based actions.

type ProfileView = { label: string; scope: string; tableCount: number; global: boolean };
type TableLink = { table: string; column: string };
type TableView = { name: string; links: TableLink[]; tableKind: ManagedTableKind; global: boolean; ownerProfile: string };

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
type AdminTab = "general" | "modules";
type ColumnView = { name: string; dataType: string; linkedValue: { table: string; column: string; link: string } | null; nullable: boolean; primaryKey: boolean; quantityLedger: boolean; system: boolean };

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
  const [tab, setTab] = useState<AdminTab>(location.state?.tab === "modules" ? "modules" : "general");
  const [searchParams] = useSearchParams();
  const auth = useAuth();
  const ws = useWorkspace();
  const [createOpen, setCreateOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileCurrency, setProfileCurrency] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [tables, setTables] = useState<TableView[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<ColumnView[]>([]);
  const [tableStats, setTableStats] = useState<Record<string, TableStats>>({});
  const [rowCounts, setRowCounts] = useState<Record<string, { count?: number; error?: string }>>({});
  const [tableQuery, setTableQuery] = useState("");
  const [profileQuery, setProfileQuery] = useState("");
  const [hiddenKinds, setHiddenKinds] = useState<ManagedTableKind[]>(storedHiddenKinds);
  const [caps, setCaps] = useState({ canManageTables: false, canManageScripts: false, canManageValidations: false, canImport: false, canExport: false, canExchangeRates: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [columnsLoading, setColumnsLoading] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [error, setError] = useState("");
  const tablesByProfile = useRef<Record<string, TableView[]>>({});
  const columnCache = useRef<Record<string, ColumnView[]>>({});
  const columnRequest = useRef(0);
  const rowCountRequest = useRef(0);
  const initialLoadStarted = useRef(false);
  const focusTable = useRef("");
  const tableList = useRef<HTMLDivElement>(null);
  const profileList = useRef<HTMLDivElement>(null);

  const isAdmin = auth.role === "admin" || auth.role === "superadmin";

  async function createProfile() {
    if (creating || !await confirmDiscardUnsavedChanges()) return;
    setCreating(true);
    setCreateError("");
    try {
      const name = profileName.trim();
      await api.createProfile(name, profileCurrency.trim().toUpperCase() || undefined);
      setCreateOpen(false);
      setProfileName("");
      setProfileCurrency("");
      ws.setProfiles([...new Set([...useWorkspace.getState().profiles, name])]);
      ws.setSelectedProfile(name);
      nav(`/admin?profile=${encodeURIComponent(name)}`);
      await load();
    } catch (cause) {
      setCreateError(translateError(cause));
    } finally {
      setCreating(false);
    }
  }

  async function load() {
    if (catalogVersion === 0) setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      const [tree, catalog, authz] = await Promise.all([
        api.getProfileTree() as any,
        api.getTableCatalog(undefined) as any,
        api.getAuthorization().catch(() => null as any),
      ]);

      const rawProfiles: any[] = tree.profiles ?? [];
      const shared = tree.shared_profile_name ?? tree.sharedProfileName ?? "";
      const globalByName = new Map<string, any>();
      (catalog.tables ?? []).filter((table: any) => !!table.global).forEach((table: any) => globalByName.set(String(table.name), table));
      const globalTables = Array.from(globalByName.values());

      const profileViews: ProfileView[] = [{
        label: tr("admin-global-label"),
        scope: shared,
        tableCount: globalTables.length,
        global: true,
      }, ...rawProfiles.map((p: any) => ({
        label: p.name,
        scope: p.name,
        tableCount: (p.tables ?? []).filter((table: any) => !table.global).length,
        global: false,
      }))].filter((profile) => !!profile.scope);
      setProfiles(profileViews);

      const nextTablesByProfile: Record<string, TableView[]> = {};
      for (const profile of profileViews) {
        const rawTables = profile.global
          ? globalTables
          : (rawProfiles.find((candidate: any) => candidate.name === profile.scope)?.tables ?? []).filter((table: any) => !table.global);
        nextTablesByProfile[profile.scope] = rawTables.map((table: any) => ({
          name: table.name,
          links: (table.depends_on ?? table.dependsOn ?? []).map((dependency: any) => ({
            table: typeof dependency === "string" ? dependency : dependency.table_name ?? dependency.tableName ?? "",
            column: typeof dependency === "string" ? "" : dependency.column_name ?? dependency.columnName ?? "",
          })).filter((link: TableLink) => link.table),
          tableKind: parseManagedTableKind(table.table_kind ?? table.tableKind),
          global: !!table.global,
          ownerProfile: table.profile_name ?? table.profileName ?? profile.scope,
        }));
      }
      tablesByProfile.current = nextTablesByProfile;
      columnCache.current = {};
      setTableStats({});
      setRowCounts({});

      // Determine caps from authorization if available; fallback to role
      if (authz?.permissions) {
        const has = (object: string, action: string) => (authz.permissions as any[]).some((perm: any) => perm.object === object && perm.action === action);
        // web/admin/admin checks struct:* and data:*/exchange-rates scopes
        setCaps({
          canManageTables: has("struct:table", "manage") || isAdmin,
          canManageScripts: has("struct:script", "manage") || isAdmin,
          canManageValidations: has("struct:validation", "manage") || isAdmin,
          canImport: has("data:*", "import") || isAdmin,
          canExport: has("data:*", "export") || isAdmin,
          canExchangeRates: has("exchange-rates:*", "read") || isAdmin,
        });
      } else {
        setCaps({ canManageTables: isAdmin, canManageScripts: isAdmin, canManageValidations: isAdmin, canImport: isAdmin, canExport: isAdmin, canExchangeRates: isAdmin });
      }

      setCatalogVersion((version) => version + 1);
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function selectProfile(scope: string, preferredTable?: string | null) {
    setSelectedProfile(scope);
    const scopedTables = tablesByProfile.current[scope] ?? [];
    setTables(scopedTables);
    const targetTable = scopedTables.find((table) => table.name === preferredTable) ?? scopedTables[0];
    ws.setSelectedProfile(scope);
    if (targetTable) await selectTable(targetTable.name, scope);
    else {
      columnRequest.current += 1;
      setSelectedTable(null);
      setColumns([]);
      setColumnsLoading(false);
      ws.setSelectedTable("", scope);
    }
  }

  async function selectTable(tableName: string, profileScope?: string) {
    const scope = profileScope ?? selectedProfile;
    if (!scope) return;
    setSelectedTable(tableName);
    ws.setSelectedTable(tableName, scope);
    const cacheKey = `${scope}\u0000${tableName}`;
    const cached = columnCache.current[cacheKey];
    if (cached) {
      columnRequest.current += 1;
      setColumns(cached);
      setColumnsLoading(false);
      return;
    }
    const request = ++columnRequest.current;
    setColumns([]);
    setColumnsLoading(true);
    try {
      const details: any = await api.getProfileDetails(scope);
      if (request !== columnRequest.current) return;
      const stats: Record<string, TableStats> = {};
      for (const tableDetail of details.tables ?? []) {
        const key = `${scope}\u0000${tableDetail.name}`;
        columnCache.current[key] = columnsForTable(tableDetail);
        stats[key] = { scripts: (tableDetail.scripts ?? []).length, columns: columnCache.current[key].filter((column) => !column.system).length };
      }
      setTableStats((current) => ({ ...current, ...stats }));
      const loadedColumns = columnCache.current[cacheKey];
      if (!loadedColumns) {
        setColumns([]);
        return;
      }
      setColumns(loadedColumns);
    } catch (e: any) {
      if (request !== columnRequest.current) return;
      setError(translateError(e));
      setColumns([]);
    } finally {
      if (request === columnRequest.current) setColumnsLoading(false);
    }
  }

  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (catalogVersion === 0 || profiles.length === 0) return;
    const requestedProfile = searchParams.get("profile") ?? "";
    const requestedTable = searchParams.get("table") ?? "";
    const rememberedProfile = ws.selectedProfileForTable || ws.selectedProfile;
    const nextProfile = profiles.some((profile) => profile.scope === requestedProfile)
      ? requestedProfile
      : profiles.some((profile) => profile.scope === rememberedProfile) ? rememberedProfile : profiles[0].scope;
    const rememberedTable = nextProfile === requestedProfile && requestedTable
      ? requestedTable
      : nextProfile === rememberedProfile ? ws.selectedTable : null;
    focusTable.current = nextProfile === requestedProfile ? requestedTable : "";
    void selectProfile(nextProfile, rememberedTable);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogVersion, searchParams.toString()]);

  useEffect(() => {
    if (!selectedTable || focusTable.current !== selectedTable) return;
    const row = tableList.current?.querySelector<HTMLElement>(`[data-admin-table="${CSS.escape(selectedTable)}"]`);
    if (!row) return;
    focusTable.current = "";
    row.scrollIntoView({ block: "nearest" });
    row.focus({ preventScroll: true });
  }, [selectedTable, tables, loading]);

  // Bring the selected profile into the profile pane's view, e.g. when opened from a link.
  useEffect(() => {
    if (!selectedProfile) return;
    profileList.current
      ?.querySelector<HTMLElement>(`[data-admin-profile="${CSS.escape(selectedProfile)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedProfile, profiles, loading]);

  useEffect(() => {
    if (!selectedProfile) return;
    const request = ++rowCountRequest.current;
    const pending = (tablesByProfile.current[selectedProfile] ?? [])
      .filter((table) => !(`${table.ownerProfile}\u0000${table.name}` in rowCounts));
    let next = 0;
    async function worker() {
      while (rowCountRequest.current === request && next < pending.length) {
        const table = pending[next++];
        let result: { count?: number; error?: string };
        try {
          result = { count: await api.getRecordCount(table.ownerProfile, table.name) };
        } catch (cause) {
          result = { error: translateError(cause) };
        }
        if (rowCountRequest.current === request) {
          setRowCounts((counts) => ({ ...counts, [`${table.ownerProfile}\u0000${table.name}`]: result }));
        }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, pending.length) }, () => worker()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProfile, catalogVersion]);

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
  const sharedScope = profiles.find((profile) => profile.global)?.scope ?? "";
  // A link names only a table: it means the profile's own table of that name,
  // otherwise the shared one.
  const linkTargetProfile = (scope: string, table: string) =>
    (tablesByProfile.current[scope] ?? []).some((candidate) => candidate.name === table) ? scope
      : (tablesByProfile.current[sharedScope] ?? []).some((candidate) => candidate.name === table) ? sharedScope : scope;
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
    ? groupLinks(Object.entries(tablesByProfile.current).flatMap(([scope, scopeTables]) => scopeTables.flatMap((table) => table.links
      .filter((link) => link.table === selectedView.name && linkTargetProfile(scope, link.table) === selectedProfile)
      .map((link) => ({ profile: scope, table: table.name, column: link.column })))))
    : [];

  function openLinkedTable(linked: LinkedTable) {
    setTableQuery("");
    nav(`/admin?profile=${encodeURIComponent(linked.profile)}&table=${encodeURIComponent(linked.table)}`);
  }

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
        value={tab}
        onSwitch={async (value) => {
          if (tab === "modules" && !await confirmDiscardUnsavedChanges()) return;
          setTab(value);
        }}
        label={tr("nav-admin")}
        className="min-h-0 flex-1"
        sections={[
          { value: "general", label: tr("settings-general") },
          { value: "modules", label: tr("modules-defaults-title"), hidden: !canManage(auth.permissions, STRUCT_PROFILE) },
        ]}
      >
        {canManage(auth.permissions, STRUCT_PROFILE) && <TabsContent value="modules" className="min-h-0 overflow-y-auto">
          <ModuleSettings scope={{ kind: "defaults" }} />
        </TabsContent>}
        <TabsContent value="general" className="@container flex min-h-0 flex-col gap-3">
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {loading ? (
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
                    <DialogDescription>{tr("profile-create-description")}</DialogDescription>
                  </DialogHeader>
                  <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void createProfile(); }}>
                    <div className="space-y-2">
                      <Label htmlFor="new-profile-name">{tr("label-profile-name")}</Label>
                      <Input id="new-profile-name" value={profileName} onChange={(event) => setProfileName(event.target.value)} required pattern="[a-z][a-z0-9_]*" maxLength={63} disabled={creating} autoFocus />
                      <p className={uiText.hint}>{tr("profile-create-name-hint")}</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-profile-currency">{tr("builder-accounting-currency")}</Label>
                      <Input id="new-profile-currency" value={profileCurrency} onChange={(event) => setProfileCurrency(event.target.value.toUpperCase())} pattern="[A-Z]{3}" maxLength={3} placeholder="EUR" disabled={creating} />
                      <p className={uiText.hint}>{tr("profile-create-currency-hint")}</p>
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
                      onClick={() => nav(`/admin?profile=${encodeURIComponent(p.scope)}`)}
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
              {!selectedProfile ? (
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
                      const stats = tableStats[`${selectedProfile}\u0000${t.name}`];
                      const rows = rowCounts[`${t.ownerProfile}\u0000${t.name}`];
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
                          <span
                            className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
                            title={rows?.error ?? tr("admin-table-counts-title", { rows: rows?.count ?? "…", links: linkedTargets(t.links).length, scripts: stats?.scripts ?? "–", columns: stats?.columns ?? "–" })}
                          >
                            <span className={rows?.error ? "text-destructive-text" : ""}>{rows ? rows.error ? tr("msg-error") : compactCount(rows.count ?? 0) : "…"}</span>
                            /{linkedTargets(t.links).length}/{stats?.scripts ?? "–"}/{stats?.columns ?? "–"}
                          </span>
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
                {columnsLoading ? (
                  <Skeleton className="min-h-[180px] w-full" />
                ) : !selectedTable ? (
                  <Placeholder>
                    {tr("admin-select-table-inspect")}
                  </Placeholder>
                ) : columns.length === 0 ? (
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
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 [&_button]:h-7 [&_button]:px-2 [&_button]:text-xs">
          <Button size="sm" variant="secondary" disabled={!selectedTable} onClick={() => selectedTable && nav("/record")}>
            {tr("gui-open-record")}
            <ArrowRight />
          </Button>
          <Button size="sm" variant="outline" onClick={() => nav("/record?search=1")}>{tr("nav-search")}</Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!selectedTable || !selectedProfile}
            onClick={() => {
              if (!selectedTable || !selectedProfile) return;
              const owner = tables.find((table) => table.name === selectedTable)?.ownerProfile || selectedProfile;
              nav(`/table-settings/data-entry?${new URLSearchParams({ profile: owner, table: selectedTable })}`);
            }}
          >
            {tr("settings-carry-rules")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !selectedProfile || !caps.canImport} onClick={() => nav("/import")}>
            <Users />
            {tr("nav-import")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canExport} onClick={() => nav("/export")}>
            {tr("nav-export")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageTables} onClick={() => nav("/table-settings")}>
            {tr("nav-design")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageScripts} onClick={() => nav("/logic")}>
            {tr("gui-logic")}
          </Button>
          <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageValidations} onClick={() => nav("/validation")}>
            {tr("nav-validations")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => nav("/create-table")}>
            {tr("builder-create-table")}
          </Button>
          {canManage(auth.permissions, STRUCT_PROFILE) && (
            <Button size="sm" variant="outline" onClick={() => { setCreateError(""); setCreateOpen(true); }} disabled={creating || loading}>
              {tr("profile-create")}
            </Button>
          )}
          <RefreshButton label={tr("gui-refresh")} loading={refreshing} onRefresh={load} />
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
