import { translate as tr, translateError } from "@/i18n";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
type TableView = { name: string; dependsOn: string[]; rowDisplayColumns: string[]; tableKind: string; global: boolean };
type ColumnView = { name: string; dataType: string; nullable: boolean; primaryKey: boolean; quantityLedger: boolean; system: boolean };

export default function AdminPage() {
  const nav = useNavigate();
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
      const [tree, authz] = await Promise.all([
        api.getProfileTree() as any,
        api.getAuthorization().catch(() => null as any),
      ]);

      // Derive shared profile: the one that holds most global tables, or first with global flag
      const rawProfiles: any[] = tree.profiles ?? [];
      let shared = "";
      let maxGlobal = -1;
      for (const p of rawProfiles) {
        const globalCount = (p.tables ?? []).filter((t: any) => t.global).length;
        if (globalCount > maxGlobal) {
          maxGlobal = globalCount;
          shared = globalCount > 0 ? p.name : shared;
        }
      }
      // Fallback: if server exposes shared_profile directly
      if (tree.shared_profile) shared = tree.shared_profile;
      if (tree.sharedProfile) shared = tree.sharedProfile;
      setSharedProfile(shared);

      const profileViews: ProfileView[] = rawProfiles.map((p: any) => ({
        label: p.name === shared && shared ? tr("admin-shared-global") : p.name,
        scope: p.name,
        tableCount: (p.tables ?? []).length,
        global: p.name === shared,
      }));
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

      // Auto-select first profile if none
      const initialProfile = selectedProfile ?? profileViews[0]?.scope ?? null;
      if (initialProfile) {
        await selectProfile(initialProfile, rawProfiles);
      }
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setLoading(false);
    }
  }

  async function selectProfile(scope: string, rawProfilesOverride?: any[]) {
    setSelectedProfile(scope);
    setSelectedTable(null);
    setColumns([]);
    try {
      let rawProfiles = rawProfilesOverride;
      if (!rawProfiles) {
        const tree: any = await api.getProfileTree();
        rawProfiles = tree.profiles ?? [];
      }
      const prof = (rawProfiles as any[]).find((p: any) => p.name === scope);
      const tableViews: TableView[] = (prof?.tables ?? []).map((t: any) => ({
        name: t.name,
        dependsOn: (t.depends_on ?? t.dependsOn ?? []).map((d: any) => typeof d === "string" ? d : d.table_name ?? d.tableName ?? ""),
        rowDisplayColumns: t.row_display_columns ?? t.rowDisplayColumns ?? [],
        tableKind: t.table_kind ?? t.tableKind ?? "user",
        global: !!t.global,
      }));
      setTables(tableViews);
      if (tableViews[0]) await selectTable(tableViews[0].name, scope);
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
  }, []);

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
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Settings2 className="h-6 w-6 text-primary" />{tr("nav-admin")}</h1>
        <p className="break-words text-sm text-muted-foreground">{tr("gui-profile-tables-columns-shared-tables-live-in")}<span className="break-all font-medium text-foreground">{sharedProfile ? tr("dynamic-sharedprofile-global", { sharedProfile: sharedProfile }) : tr("msg-the-shared-profile")}</span>{tr("gui-and-are-visible-from-every-profile")}</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Skeleton className="h-[320px] w-full" />
          <Skeleton className="h-[320px] w-full" />
          <Skeleton className="h-[320px] w-full" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Profiles */}
          <Card className="flex flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2"><Layers className="h-4 w-4" />{tr("admin-profiles")}</CardTitle>
              <CardDescription>{profiles.length} {tr("msg-profile-s")}{sharedProfile ? tr("dynamic-shared-sharedprofile", { sharedProfile: sharedProfile }) : tr("msg-no-shared-profile-detected")}</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 space-y-2">
              <ScrollArea className="h-[360px] rounded-md border">
                <div className="divide-y">
                  {profiles.map((p) => (
                    <button
                      key={p.scope}
                      onClick={() => selectProfile(p.scope)}
                      className={`flex min-w-0 w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left hover:bg-accent ${selectedProfile === p.scope ? "bg-accent" : ""}`}
                    >
                      {p.global ? <Globe className="h-4 w-4 text-primary shrink-0" /> : <Database className="h-4 w-4 text-muted-foreground shrink-0" />}
                      <span className={`min-w-0 break-words text-sm font-medium ${selectedProfile === p.scope ? "text-primary" : ""}`}>{p.label}</span>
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
          </Card>

          {/* Tables */}
          <Card className="flex flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2"><Table2 className="h-4 w-4" />{tr("admin-tables-heading")}</CardTitle>
              <CardDescription>{selectedProfile ? tr("dynamic-length-table-s-in-selectedprofile", { length: tables.length, selectedProfile: selectedProfile }) : tr("msg-select-a-profile")}</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 space-y-2">
              {!selectedProfile ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{tr("gui-select-a-profile-to-browse-its-tables")}</div>
              ) : (
                <ScrollArea className="h-[360px] rounded-md border">
                  <div className="divide-y">
                    {tables.map((t) => (
                      <button
                        key={t.name}
                        onClick={() => selectTable(t.name)}
                        className={`flex min-w-0 w-full flex-wrap items-start gap-2 px-3 py-2.5 text-left hover:bg-accent ${selectedTable === t.name ? "bg-accent" : ""}`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className={`flex min-w-0 flex-wrap items-center gap-1 break-words text-sm font-medium ${selectedTable === t.name ? "text-primary" : ""}`}>
                            {t.name} {t.global && <Badge variant="secondary" className="text-[10px]">{tr("gui-global")}</Badge>} {t.tableKind === "system" && <Badge variant="outline" className="text-[10px]">{tr("column-flag-system")}</Badge>}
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
          </Card>

          {/* Columns */}
          <Card className="flex flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2"><Wrench className="h-4 w-4" />{tr("admin-columns")}</CardTitle>
              <CardDescription>{selectedTable ? tr("dynamic-length-user-length-2-system", { length: userColumns.length, length_2: systemColumns.length }) : tr("msg-select-a-table")}</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 space-y-3">
              {!selectedTable ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{tr("admin-select-table-inspect")}</div>
              ) : columns.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{tr("gui-no-columns")}</div>
              ) : (
                <>
                  {userColumns.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{tr("gui-user-columns")}</div>
                      <div className="rounded-md border divide-y max-h-[180px] overflow-auto">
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
                      <div className="rounded-md border divide-y max-h-[120px] overflow-auto bg-muted/20">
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

              <Separator />

              <div className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                <Button size="sm" variant="outline" disabled={!selectedTable || !selectedProfile || !caps.canImport} onClick={() => nav("/import")}><Users className="mr-1 h-3 w-3" />{tr("nav-import")}</Button>
                <Button size="sm" variant="outline" disabled={!selectedTable || !caps.canExport} onClick={() => nav("/export")}>{tr("nav-export")}</Button>
                <Button size="sm" variant="outline" disabled={!caps.canExchangeRates} onClick={() => nav("/exchange-rates")}>{tr("nav-rates")}</Button>
                <Button size="sm" variant="outline" onClick={() => nav("/search")}>{tr("nav-search")}</Button>
              </div>
              <p className="text-xs text-muted-foreground">{tr("gui-actions-respect-the-same-grants-as-web-import-needs")}<code>{tr("gui-insert")}</code>{tr("gui-export-needs")}<code>{tr("gui-read")}</code>{tr("gui-rates-needs")}<code>{tr("gui-exchange-rates-read")}</code>.</p>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="bg-muted/20">
        <CardContent className="py-3 flex flex-wrap items-center gap-2 text-xs">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span>{tr("gui-need-to-change-who-can-do-what")}<span className="font-medium">{tr("gui-permissions-roles-grants")}</span>{tr("gui-is-the-same-matrix-as-web")}</span>
          <Button size="sm" variant="ghost" className="w-full sm:ml-auto sm:w-auto" onClick={() => nav("/permissions")}>{tr("gui-open-permissions")}<ArrowRight className="ml-1 h-3 w-3" /></Button>
        </CardContent>
      </Card>
    </div>
  );
}
