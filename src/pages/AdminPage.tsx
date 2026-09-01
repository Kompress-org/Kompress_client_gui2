import { translate as tr, translateError } from "@/i18n";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShieldCheck, Database, Table2, Layers, Settings2, Users, ArrowRight, Globe, Wrench } from "lucide-react";

// Port of `web/src/pages/admin/admin/state.rs` + `ui.rs` + `table_definition` overview
// plus `web/src/pages/permissions/common` nav gates. Shows the admin console that
// the TUI and web expose to admin/superadmin: profile scope → tables → columns,
// with system vs user columns, table_kind, global flag, and permission-based actions.

type ProfileView = { label: string; scope: string; tableCount: number; global: boolean };
type TableView = { name: string; dependsOn: string[]; rowDisplayColumns: string[]; tableKind: string; global: boolean; ownerProfile: string };
type ColumnView = { name: string; dataType: string; nullable: boolean; primaryKey: boolean; quantityLedger: boolean; system: boolean };

export default function AdminPage() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const auth = useAuth();
  const ws = useWorkspace();
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [sharedProfile, setSharedProfile] = useState("");
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [tables, setTables] = useState<TableView[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<ColumnView[]>([]);
  const [caps, setCaps] = useState({ canManageTables: false, canManageScripts: false, canManageValidations: false, canImport: false, canExport: false, canExchangeRates: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isAdmin = auth.role === "admin" || auth.role === "superadmin";

  async function load() {
    setLoading(true);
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

      const requestedProfile = searchParams.get("profile") ?? "";
      const requestedTable = searchParams.get("table") ?? "";
      const rememberedProfile = ws.selectedProfileForTable || ws.selectedProfile;
      const initialProfile = (profileViews.some((profile) => profile.scope === requestedProfile) ? requestedProfile : null) ?? selectedProfile ?? (profileViews.some((profile) => profile.scope === rememberedProfile) ? rememberedProfile : profileViews[0]?.scope) ?? null;
      if (initialProfile) {
        const rememberedTable = initialProfile === requestedProfile && requestedTable ? requestedTable : initialProfile === (ws.selectedProfileForTable || ws.selectedProfile) ? (selectedTable ?? ws.selectedTable) : null;
        await selectProfile(initialProfile, rawProfiles, rememberedTable, shared, globalTables);
      }
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setLoading(false);
    }
  }

  async function selectProfile(scope: string, rawProfilesOverride?: any[], preferredTable?: string | null, sharedProfileOverride?: string, globalTablesOverride?: any[]) {
    setSelectedProfile(scope);
    setSelectedTable(null);
    setColumns([]);
    try {
      let rawProfiles = rawProfilesOverride;
      if (!rawProfiles) {
        const tree: any = await api.getProfileTree();
        rawProfiles = tree.profiles ?? [];
      }
      const sharedScope = sharedProfileOverride ?? sharedProfile;
      const prof = (rawProfiles as any[]).find((p: any) => p.name === scope);
      const scopedTables = scope === sharedScope ? (globalTablesOverride ?? []) : (prof?.tables ?? []).filter((table: any) => !table.global);
      const tableViews: TableView[] = scopedTables.map((t: any) => ({
        name: t.name,
        dependsOn: (t.depends_on ?? t.dependsOn ?? []).map((d: any) => typeof d === "string" ? d : d.table_name ?? d.tableName ?? ""),
        rowDisplayColumns: t.row_display_columns ?? t.rowDisplayColumns ?? [],
        tableKind: t.table_kind ?? t.tableKind ?? "user",
        global: !!t.global,
        ownerProfile: t.profile_name ?? t.profileName ?? scope,
      }));
      setTables(tableViews);
      const targetTable = tableViews.find((table) => table.name === preferredTable) ?? tableViews[0];
      if (targetTable) await selectTable(targetTable.name, scope);
      else ws.setSelectedTable("", scope);
      ws.setSelectedProfile(scope);
    } catch (e: any) {
      setError(translateError(e));
    }
  }

  async function selectTable(tableName: string, profileScope?: string) {
    const scope = profileScope ?? selectedProfile;
    if (!scope) return;
    setSelectedTable(tableName);
    ws.setSelectedTable(tableName, scope);
    try {
      const details: any = await api.getProfileDetails(scope);
      const detail = (details.tables ?? []).find((t: any) => t.name === tableName);
      if (!detail) {
        setColumns([]);
        return;
      }
      const cols: ColumnView[] = (detail.columns ?? []).map((c: any) => ({
        name: c.name,
        dataType: c.field_type ?? c.fieldType ?? c.data_type ?? c.dataType ?? "text",
        nullable: !(c.required ?? false),
        primaryKey: !!(c.primary_key ?? c.primaryKey ?? c.is_primary_key ?? false),
        quantityLedger: !!(c.quantity_ledger ?? c.quantityLedger ?? false),
        system: !!(c.system ?? false),
      }));
      // Also merge column_behaviors system flag if present
      const behaviors: Record<string, any> = detail.column_behaviors ?? detail.columnBehaviors ?? {};
      for (const col of cols) {
        const beh = behaviors[col.name];
        if (beh?.system) col.system = true;
      }
      setColumns(cols);
    } catch (e: any) {
      setError(translateError(e));
      setColumns([]);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  const userColumns = columns.filter((c) => !c.system);
  const systemColumns = columns.filter((c) => c.system);

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <Alert><AlertDescription className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0" />{tr("gui-admin-console-is-available-to-admin-and-superadmin-role")}<span className="font-medium">{auth.role || "—"}</span>.</AlertDescription></Alert>
        <Card className="border-dashed"><CardContent className="py-8 text-center text-sm text-muted-foreground">{tr("gui-ask-an-admin-to-grant-you-access-or-switch-to-an-admin-")}</CardContent></Card>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-4 overflow-x-hidden lg:min-h-0 lg:flex-1 lg:overflow-y-hidden">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Settings2 className="h-6 w-6 text-primary" />{tr("nav-admin")}</h1>
        <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground">
          <span>{tr("gui-profile-tables-columns-shared-tables-live-in")}</span>
          <span className="break-all font-medium text-foreground">{sharedProfile ? tr("dynamic-sharedprofile-global", { sharedProfile: sharedProfile }) : tr("msg-the-shared-profile")}</span>
          <span>{tr("gui-and-are-visible-from-every-profile")}</span>
        </p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}

      {loading ? (
        <Skeleton className="min-h-[320px] w-full flex-1 lg:min-h-0" />
      ) : (
        <Card className="grid min-h-[480px] flex-1 grid-cols-1 gap-0 overflow-hidden py-0 lg:min-h-0 lg:grid-cols-[0.8fr_1fr_1.2fr]">
          {/* Profiles */}
          <section className="flex min-h-0 min-w-0 flex-col gap-4 py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-base flex items-center gap-2"><Layers className="h-4 w-4" />{tr("admin-profiles")}</CardTitle>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-4">
              <ScrollArea className="min-h-[240px] flex-1 rounded-md border lg:min-h-0">
                <div className="divide-y">
                  {profiles.map((p) => (
                    <button
                      key={p.scope}
                      onClick={() => nav(`/admin?profile=${encodeURIComponent(p.scope)}`)}
                      className={`flex min-w-0 w-full flex-wrap items-center gap-2 px-2 py-2.5 text-left hover:bg-accent ${selectedProfile === p.scope ? "bg-accent" : ""}`}
                    >
                      {p.global ? <Globe className="h-4 w-4 text-primary shrink-0" /> : <Database className="h-4 w-4 text-muted-foreground shrink-0" />}
                      <span className={`min-w-0 break-words text-sm font-medium ${selectedProfile === p.scope ? "text-primary" : ""}`}>{p.label}</span>
                      {p.global && <Badge variant="secondary" className="text-[10px]">{tr("admin-shared-by-every-profile")}</Badge>}
                      <span className="ml-auto break-words text-xs text-muted-foreground">{p.tableCount} {tr("msg-tables")}</span>
                    </button>
                  ))}
                  {profiles.length === 0 && <div className="p-6 text-center text-sm text-muted-foreground">{tr("gui-no-profiles")}</div>}
                </div>
              </ScrollArea>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => nav("/create-table")}>{tr("builder-create-table")}</Button>
                <Button size="sm" variant="ghost" onClick={load}>{tr("gui-refresh")}</Button>
              </div>
            </CardContent>
          </section>

          {/* Tables */}
          <section className="flex min-h-0 min-w-0 flex-col gap-4 border-t py-4 lg:border-l lg:border-t-0">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-base flex items-center gap-2"><Table2 className="h-4 w-4" />{tr("admin-tables-heading")}</CardTitle>
              <CardDescription>{selectedProfile ? tr("dynamic-length-table-s-in-selectedprofile", { length: tables.length, selectedProfile: selectedProfile }) : tr("msg-select-a-profile")}</CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-2 px-4">
              {!selectedProfile ? (
                <div className="flex min-h-[240px] flex-1 items-center justify-center text-center text-sm text-muted-foreground">{tr("gui-select-a-profile-to-browse-its-tables")}</div>
              ) : (
                <ScrollArea className="min-h-[240px] flex-1 rounded-md border lg:min-h-0">
                  <div className="divide-y">
                    {tables.map((t) => (
                      <button
                        key={t.name}
                        onClick={() => nav(`/admin?profile=${encodeURIComponent(selectedProfile)}&table=${encodeURIComponent(t.name)}`)}
                        className={`flex min-w-0 w-full flex-wrap items-start gap-2 px-2 py-2.5 text-left hover:bg-accent ${selectedTable === t.name ? "bg-accent" : ""}`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className={`flex min-w-0 flex-wrap items-center gap-1 break-words text-sm font-medium ${selectedTable === t.name ? "text-primary" : ""}`}>
                            {t.name} {t.global ? <Badge variant="secondary" className="text-[10px]">{tr("gui-global")}</Badge> : <Badge variant="outline" className="text-[10px]">{tr("grants-profile-prefix")} {t.ownerProfile}</Badge>} {t.tableKind === "system" && <Badge variant="outline" className="text-[10px]">{tr("column-flag-system")}</Badge>}
                          </div>
                          <div className="break-words text-xs text-muted-foreground">
                            {t.dependsOn.length ? tr("dynamic-value1", { value1: t.dependsOn.join(", ") }) : tr("msg-no-dependencies")}
                            {t.rowDisplayColumns.length ? tr("dynamic-display-value1", { value1: t.rowDisplayColumns.join(", ") }) : ""}
                          </div>
                        </div>
                      </button>
                    ))}
                    {tables.length === 0 && <div className="p-6 text-center text-sm text-muted-foreground">{tr("gui-no-tables-in-this-profile")}</div>}
                  </div>
                </ScrollArea>
              )}
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" disabled={!selectedTable} onClick={() => selectedTable && nav("/record")}>{tr("gui-open-record")}<ArrowRight className="ml-1 h-3 w-3" /></Button>
                <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageTables} onClick={() => nav("/design")}>{tr("nav-design")}</Button>
                <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageScripts} onClick={() => nav("/logic")}>{tr("gui-logic")}</Button>
                <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canManageValidations} onClick={() => nav("/validation")}>{tr("nav-validations")}</Button>
              </div>
            </CardContent>
          </section>

          {/* Columns */}
          <section className="flex min-h-0 min-w-0 flex-col gap-4 border-t py-4 lg:border-l lg:border-t-0">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-base flex items-center gap-2"><Wrench className="h-4 w-4" />{tr("admin-columns")}</CardTitle>
              <CardDescription>{selectedTable ? tr("dynamic-length-user-length-2-system", { length: userColumns.length, length_2: systemColumns.length }) : tr("msg-select-a-table")}</CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-3 px-4">
              <div className="min-h-0 flex-1 overflow-y-auto">
              {!selectedTable ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{tr("admin-select-table-inspect")}</div>
              ) : columns.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{tr("gui-no-columns")}</div>
              ) : (
                <>
                  {userColumns.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{tr("gui-user-columns")}</div>
                      <div className="max-h-[180px] divide-y overflow-auto rounded-md border">
                        {userColumns.map((c) => (
                          <div key={c.name} className="flex min-w-0 flex-wrap items-center gap-2 px-2 py-1.5">
                            <span className="min-w-0 flex-1 break-words text-sm font-medium">{c.name}</span>
                            <span className="break-words text-xs text-muted-foreground">{c.dataType}</span>
                            <span className="flex flex-wrap gap-1">
                              {c.primaryKey && <Badge variant="secondary" className="text-[10px]">{tr("gui-pk")}</Badge>}
                              {!c.nullable && <Badge variant="outline" className="text-[10px]">{tr("column-flag-required")}</Badge>}
                              {c.quantityLedger && <Badge variant="outline" className="text-[10px]">{tr("gui-ledger")}</Badge>}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {systemColumns.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{tr("gui-system-columns")}</div>
                      <div className="max-h-[120px] divide-y overflow-auto rounded-md border bg-muted/20">
                        {systemColumns.map((c) => (
                          <div key={c.name} className="flex min-w-0 flex-wrap items-center gap-2 px-2 py-1.5">
                            <span className="min-w-0 flex-1 break-words text-sm font-medium">{c.name}</span>
                            <span className="break-words text-xs text-muted-foreground">{c.dataType}</span>
                            <Badge variant="secondary" className="text-[10px]">{tr("column-flag-system")}</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {userColumns.length === 0 && systemColumns.length === 0 && <div className="py-6 text-center text-xs text-muted-foreground">{tr("gui-no-columns-to-display")}</div>}
                </>
              )}
              </div>

              <Separator />

              <div className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-3">
                <Button size="sm" variant="outline" disabled={!selectedTable || !selectedProfile || !caps.canImport} onClick={() => nav("/import")}><Users className="mr-1 h-3 w-3" />{tr("nav-import")}</Button>
                <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canExport} onClick={() => nav("/export")}>{tr("nav-export")}</Button>
                <Button size="sm" variant="outline" onClick={() => nav("/search")}>{tr("nav-search")}</Button>
              </div>
            </CardContent>
          </section>
        </Card>
      )}
    </div>
  );
}
