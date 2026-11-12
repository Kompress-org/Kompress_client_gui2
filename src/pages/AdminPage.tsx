import { PageLayout } from "@/components/layout/PageLayout";
import { SelectionRow } from "@/components/layout/SelectionRow";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { canManage, STRUCT_PROFILE } from "@/lib/authz";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { ModuleSettings } from "@/components/modules/ModuleSettings";
import { TabsContent } from "@/components/ui/tabs";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ReindexRecordPicker } from "@/components/records/ReindexRecordPicker";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Database, Table2, Layers, Settings2, Users, ArrowRight, Globe, Wrench, Loader2, RefreshCw } from "lucide-react";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { Placeholder } from "@/components/layout/Placeholder";
import { useConfirm } from "@/components/layout/ConfirmDialogProvider";
import { RefreshButton } from "@/components/layout/RefreshButton";

// Port of `web/src/pages/admin/admin/state.rs` + `ui.rs` + `table_definition` overview
// plus `web/src/pages/permissions/common` nav gates. Shows the admin console that
// the TUI and web expose to admin/superadmin: profile scope → tables → columns,
// with system vs user columns, table_kind, global flag, and permission-based actions.

type ProfileView = { label: string; scope: string; tableCount: number; global: boolean };
type TableView = { name: string; dependsOn: string[]; global: boolean; ownerProfile: string };
type TableStats = { scripts: number; columns: number };
type AdminTab = "general" | "modules" | "maintenance";
type ColumnView = { name: string; dataType: string; nullable: boolean; primaryKey: boolean; quantityLedger: boolean; system: boolean };

function columnsForTable(detail: any): ColumnView[] {
  const columns: ColumnView[] = (detail.columns ?? []).map((column: any) => ({
    name: column.name,
    dataType: column.field_type ?? column.fieldType ?? column.data_type ?? column.dataType ?? "text",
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

export default function AdminPage() {
  const nav = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<AdminTab>(location.state?.tab === "modules" ? "modules" : "general");
  const [searchParams] = useSearchParams();
  const auth = useAuth();
  const ws = useWorkspace();
  const confirm = useConfirm();
  const [createOpen, setCreateOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileCurrency, setProfileCurrency] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [sharedProfile, setSharedProfile] = useState("");
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [tables, setTables] = useState<TableView[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<ColumnView[]>([]);
  const [tableStats, setTableStats] = useState<Record<string, TableStats>>({});
  const [tableQuery, setTableQuery] = useState("");
  const [caps, setCaps] = useState({ canManageTables: false, canManageScripts: false, canManageValidations: false, canImport: false, canExport: false, canExchangeRates: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [columnsLoading, setColumnsLoading] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [error, setError] = useState("");
  const [reindexTable, setReindexTable] = useState("");
  const [reindexBusy, setReindexBusy] = useState<"rows" | "table" | "profile" | null>(null);
  const [recordChoices, setRecordChoices] = useState<Record<string, string>>({});
  const [recordPickerOpen, setRecordPickerOpen] = useState(false);
  const [reindexError, setReindexError] = useState("");
  const [reindexResult, setReindexResult] = useState("");
  const tablesByProfile = useRef<Record<string, TableView[]>>({});
  const columnCache = useRef<Record<string, ColumnView[]>>({});
  const columnRequest = useRef(0);
  const initialLoadStarted = useRef(false);
  const focusTable = useRef("");
  const tableList = useRef<HTMLDivElement>(null);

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
      setSharedProfile(shared);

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
          dependsOn: Array.from(new Set<string>((table.depends_on ?? table.dependsOn ?? []).map((dependency: any) => typeof dependency === "string" ? dependency : dependency.table_name ?? dependency.tableName ?? "").filter(Boolean))),
          global: !!table.global,
          ownerProfile: table.profile_name ?? table.profileName ?? profile.scope,
        }));
      }
      tablesByProfile.current = nextTablesByProfile;
      columnCache.current = {};
      setTableStats({});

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

  const reindexTables = selectedProfile && selectedProfile !== sharedProfile
    ? Array.from(new Map([
        ...(tablesByProfile.current[selectedProfile] ?? []),
        ...(tablesByProfile.current[sharedProfile] ?? []),
      ].map((table) => [table.name, table])).values())
    : [];

  useEffect(() => {
    const preferred = reindexTables.some((table) => table.name === selectedTable)
      ? selectedTable ?? ""
      : reindexTables[0]?.name ?? "";
    setReindexTable((current) => reindexTables.some((table) => table.name === current) ? current : preferred);
  }, [selectedProfile, selectedTable, catalogVersion, sharedProfile]);

  useEffect(() => {
    setRecordChoices({});
    setRecordPickerOpen(false);
    setReindexError("");
    setReindexResult("");
  }, [selectedProfile, reindexTable]);

  async function runReindex(kind: "rows" | "table" | "profile") {
    if (!selectedProfile || selectedProfile === sharedProfile) return;
    setReindexError("");
    setReindexResult("");
    if (kind !== "rows") {
      const confirmed = await confirm({
        title: tr(kind === "table" ? "admin-reindex-whole-table" : "admin-reindex-whole-profile"),
        description: tr(
          kind === "table" ? "admin-reindex-confirm-table" : "admin-reindex-confirm-profile",
          kind === "table" ? { table: reindexTable, profile: selectedProfile } : { profile: selectedProfile },
        ),
        destructive: true,
      });
      if (!confirmed) return;
    }
    setReindexBusy(kind);
    try {
      const result = kind === "rows"
        ? await api.reindexTableChunk(selectedProfile, reindexTable, Object.keys(recordChoices))
        : kind === "table"
          ? await api.reindexTable(selectedProfile, reindexTable)
          : await api.reindexProfile(selectedProfile);
      setReindexResult(tr("admin-reindex-complete", {
        rows: result.row_count,
        tables: result.affected_tables,
      }));
    } catch (cause) {
      setReindexError(translateError(cause));
    } finally {
      setReindexBusy(null);
    }
  }

  const userColumns = columns.filter((c) => !c.system);
  const systemColumns = columns.filter((c) => c.system);
  const tableQueryText = tableQuery.trim().toLocaleLowerCase();
  const visibleTables = [...tables]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    .filter((table) => table.name.toLocaleLowerCase().includes(tableQueryText));
  const selectedLinks = tables.find((table) => table.name === selectedTable)?.dependsOn ?? [];

  return (
    <PageLayout>
      <PageHeader
        icon={<Settings2 className="h-6 w-6 text-primary-text" />}
        title={tr("nav-admin")}
        descriptionClassName="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground"
        description={
          <>
            <span>{tr("gui-profile-tables-columns-shared-tables-live-in")}</span>
            <span className="break-all font-medium text-foreground">
              {sharedProfile ? tr("dynamic-sharedprofile-global", { sharedProfile: sharedProfile }) : tr("msg-the-shared-profile")}
            </span>
            <span>{tr("gui-and-are-visible-from-every-profile")}</span>
          </>
        }
      />

      <SectionSwitcher
        value={tab}
        onSwitch={async (value) => {
          if (tab === "modules" && !await confirmDiscardUnsavedChanges()) return;
          setTab(value);
        }}
        label={tr("nav-admin")}
        className="space-y-4"
        sections={[
          { value: "general", label: tr("settings-general") },
          { value: "modules", label: tr("modules-defaults-title"), hidden: !canManage(auth.permissions, STRUCT_PROFILE) },
          { value: "maintenance", label: tr("admin-maintenance") },
        ]}
      >
        {canManage(auth.permissions, STRUCT_PROFILE) && <TabsContent value="modules">
          <ModuleSettings scope={{ kind: "defaults" }} />
        </TabsContent>}
        <TabsContent value="general" className="space-y-4">
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {loading ? (
        <Skeleton className="min-h-[320px] w-full flex-1 lg:min-h-0" />
      ) : (
        <Card className="grid min-h-[480px] layout-fields gap-0 overflow-hidden py-0">
          {/* Profiles */}
          <section className="flex min-h-0 min-w-0 flex-col gap-4 py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Layers className="h-4 w-4" />
                {tr("admin-profiles")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-4">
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
              <ScrollArea className="min-h-[240px] flex-1 rounded-md border lg:min-h-0">
                <div className="divide-y">
                  {profiles.map((p) => (
                    <SelectionRow
                      selected={selectedProfile === p.scope}
                      key={p.scope}
                      onClick={() => nav(`/admin?profile=${encodeURIComponent(p.scope)}`)}
                      className="min-w-0 flex-wrap items-center"
                    >
                      {p.global ? <Globe className="h-4 w-4 text-primary-text shrink-0" /> : <Database className="h-4 w-4 text-muted-foreground shrink-0" />}
                      <span className={`min-w-0 break-words text-sm font-medium ${selectedProfile === p.scope ? "text-primary-text" : ""}`}>
                        {p.label}
                      </span>
                      <span className="ml-auto break-words text-xs text-muted-foreground">
                        {p.tableCount}
                        {" "}
                        {tr("msg-tables")}
                      </span>
                    </SelectionRow>
                  ))}
                  {profiles.length === 0 && (
                    <Placeholder className="p-6">
                      {tr("gui-no-profiles")}
                    </Placeholder>
                  )}
                </div>
              </ScrollArea>
              <div className="flex flex-wrap gap-2">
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
            </CardContent>
          </section>

          {/* Tables */}
          <section className="flex min-h-0 min-w-0 flex-col gap-4 border-t py-4 lg:border-l lg:border-t-0">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Table2 className="h-4 w-4" />
                {tr("admin-tables-heading")}
              </CardTitle>
              <CardDescription>
                {selectedProfile
                  ? tr("dynamic-length-table-s-in-selectedprofile", { length: tables.length, selectedProfile: selectedProfile })
                  : tr("msg-select-a-profile")}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-4">
              {!selectedProfile ? (
                <Placeholder className="flex min-h-[240px] flex-1 items-center justify-center py-0">
                  {tr("gui-select-a-profile-to-browse-its-tables")}
                </Placeholder>
              ) : (
                <>
                <Input
                  value={tableQuery}
                  onChange={(event) => setTableQuery(event.target.value)}
                  placeholder={tr("gui-filter-tables")}
                  aria-label={tr("gui-filter-tables")}
                  className="h-8"
                />
                <div className="px-3 text-right text-xs text-muted-foreground">{tr("admin-table-counts-legend")}</div>
                <ScrollArea className="min-h-[240px] flex-1 rounded-md border lg:min-h-0">
                  <div ref={tableList} className="divide-y">
                    {visibleTables.map((t) => {
                      const stats = tableStats[`${selectedProfile}\u0000${t.name}`];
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
                            <Badge variant="outline" className="shrink-0 text-xs">
                              {tr("grants-profile-prefix")}
                              {" "}
                              {t.ownerProfile}
                            </Badge>
                          )}
                          <span
                            className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
                            title={stats ? tr("admin-table-counts-title", { links: t.dependsOn.length, scripts: stats.scripts, columns: stats.columns }) : undefined}
                          >
                            {t.dependsOn.length}/{stats?.scripts ?? "–"}/{stats?.columns ?? "–"}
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
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!selectedTable}
                  onClick={() => selectedTable && nav("/record")}
                >
                  {tr("gui-open-record")}
                  <ArrowRight />
                </Button>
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
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedTable || !caps.canManageTables}
                  onClick={() => nav("/table-settings")}
                >
                  {tr("nav-design")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedTable || !caps.canManageScripts}
                  onClick={() => nav("/logic")}
                >
                  {tr("gui-logic")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedTable || !caps.canManageValidations}
                  onClick={() => nav("/validation")}
                >
                  {tr("nav-validations")}
                </Button>
              </div>
            </CardContent>
          </section>

          {/* Columns */}
          <section className="flex min-h-0 min-w-0 flex-col gap-4 border-t py-4 lg:border-l lg:border-t-0">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Wrench className="h-4 w-4" />
                {tr("admin-columns")}
              </CardTitle>
              <CardDescription>
                {selectedTable ? (
                  <>
                    {tr("dynamic-length-user-length-2-system", { length: userColumns.length, length_2: systemColumns.length })}
                    {selectedLinks.length > 0 && (
                      <span className="block break-words">{tr("admin-links-to", { tables: selectedLinks.join(", ") })}</span>
                    )}
                  </>
                ) : tr("msg-select-a-table")}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-3 px-4">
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
                        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {tr("gui-user-columns")}
                        </div>
                        <div className="flex-1 divide-y overflow-auto rounded-md border">
                          {userColumns.map((c) => (
                            <div
                              key={c.name}
                              className="flex min-w-0 flex-wrap items-center gap-2 px-2 py-1.5"
                            >
                              <span className="min-w-0 flex-1 break-words text-sm font-medium">{c.name}</span>
                              <span className="break-words text-xs text-muted-foreground">{c.dataType}</span>
                              <span className="flex flex-wrap gap-1">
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
                              <span className="break-words text-xs text-muted-foreground">{c.dataType}</span>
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

              <Separator />

              <div className="layout-cards grid gap-1.5 text-xs">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedTable || !selectedProfile || !caps.canImport}
                  onClick={() => nav("/import")}
                >
                  <Users />
                  {tr("nav-import")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedTable || !caps.canExport}
                  onClick={() => nav("/export")}
                >
                  {tr("nav-export")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => nav("/record?search=1")}>{tr("nav-search")}</Button>
              </div>
            </CardContent>
          </section>
        </Card>
      )}

        </TabsContent>
        <TabsContent value="maintenance" className="space-y-4">
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {!loading && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <RefreshCw className="h-4 w-4" />
              {tr("admin-reindex-title")}
            </CardTitle>
            <CardDescription>{tr("admin-reindex-description")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 max-w-sm">
              <Label>{tr("admin-reindex-profile")}</Label>
              <Select
                value={selectedProfile && selectedProfile !== sharedProfile ? selectedProfile : ""}
                onValueChange={(profile) => {
                  setReindexError("");
                  setReindexResult("");
                  nav(`/admin?profile=${encodeURIComponent(profile)}`);
                }}
                disabled={reindexBusy !== null}
              >
                <SelectTrigger><SelectValue placeholder={tr("gui-choose-a-workspace")} /></SelectTrigger>
                <SelectContent>
                  {profiles.filter((profile) => !profile.global).map((profile) => (
                    <SelectItem key={profile.scope} value={profile.scope}>{profile.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!selectedProfile || selectedProfile === sharedProfile ? (<FeedbackAlert tone="info">{tr("admin-reindex-select-profile")}</FeedbackAlert>
            ) : (
              <>
                <div className="max-w-sm">
                  <div className="space-y-2">
                    <Label>{tr("admin-reindex-table")}</Label>
                    <Select
                      value={reindexTable}
                      onValueChange={setReindexTable}
                      disabled={reindexBusy !== null || reindexTables.length === 0}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={tr("msg-select-a-table")} />
                      </SelectTrigger>
                      <SelectContent>
                        {reindexTables.map((table) => (
                          <SelectItem key={table.name} value={table.name}>
                            {table.name}
                            {table.global ? ` · ${tr("gui-global")}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 rounded-md border p-4">
                  <Button variant="outline" disabled={reindexBusy !== null || !reindexTable} onClick={() => setRecordPickerOpen(true)}>{tr("admin-reindex-pick-records")}</Button>
                  <span className={uiText.help}>{tr("admin-reindex-selection-count", { count: Object.keys(recordChoices).length })}</span>
                  <Button disabled={reindexBusy !== null || Object.keys(recordChoices).length === 0} onClick={() => void runReindex("rows")}>
                    {tr("admin-reindex-refresh-selected", { count: Object.keys(recordChoices).length })}
                  </Button>
                </div>
                <ReindexRecordPicker key={`${selectedProfile}/${reindexTable}`} open={recordPickerOpen} onOpenChange={setRecordPickerOpen}
                  profile={selectedProfile} table={reindexTable} selected={recordChoices} onApply={setRecordChoices} />
                {reindexError && (
                  <ErrorAlert descriptionClassName="whitespace-pre-wrap">{reindexError}</ErrorAlert>
                )}
                {reindexResult && (<FeedbackAlert tone="success">{reindexResult}</FeedbackAlert>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={reindexBusy !== null || !reindexTable}
                    onClick={() => void runReindex("table")}
                  >
                    {reindexBusy === "table" && <Loader2 className="animate-spin" />}
                    {tr("admin-reindex-whole-table")}
                  </Button>
                  <Button disabled={reindexBusy !== null} onClick={() => void runReindex("profile")}>
                    {reindexBusy === "profile" && <Loader2 className="animate-spin" />}
                    {tr("admin-reindex-whole-profile")}
                  </Button>
                </div>
                <p className={uiText.hint}>{tr("admin-reindex-maintenance-note")}</p>
              </>
            )}
          </CardContent>
        </Card>
      )}
        </TabsContent>
      </SectionSwitcher>
    </PageLayout>
  );
}
