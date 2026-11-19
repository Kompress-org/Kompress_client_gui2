import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { Toolbar, ToolbarField, ToolbarGroup } from "@/components/layout/Toolbar";
import { ManagedTableKind, parseManagedTableKind } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Table2, Database, SearchX, Eye, ExternalLink, Settings2 } from "lucide-react";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";
import { uiText } from "@/lib/uiText";
import { uiTable } from "@/lib/uiTable";
import { PageHeader } from "@/components/layout/PageHeader";
import { RefreshButton } from "@/components/layout/RefreshButton";

const SHOW_SYSTEM_KEY = "ui:tablesShowSystem";

function initialShowSystem(): boolean {
  try {
    return localStorage.getItem(SHOW_SYSTEM_KEY) === "true";
  } catch {
    return false;
  }
}

// Editable system tables stay in the list; only locked ones hide behind the toggle.
function isLockedTable(table: any): boolean {
  return parseManagedTableKind(table.table_kind ?? table.tableKind) === ManagedTableKind.SystemLocked;
}

export default function TablesPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sharedProfile, setSharedProfile] = useState("");
  const [q, setQ] = useState("");
  const [rowCounts, setRowCounts] = useState<Record<string, { count?: number; error?: string }>>({});
  const catalogRequest = useRef(0);
  const loadedProfile = useRef("");
  const selectedProfileRef = useRef(ws.selectedProfile);
  selectedProfileRef.current = ws.selectedProfile;
  const [showSystem, setShowSystem] = useState(initialShowSystem);
  const showSystemRef = useRef(showSystem);
  showSystemRef.current = showSystem;

  function updateShowSystem(next: boolean) {
    setShowSystem(next);
    try {
      localStorage.setItem(SHOW_SYSTEM_KEY, String(next));
    } catch {}
  }

  useEffect(() => {
    void api.getProfileTree().then((tree: any) => {
      const profiles = (tree.profiles ?? []).map((profile: any) => String(profile.name)).filter(Boolean);
      const shared = String(tree.shared_profile_name ?? tree.sharedProfileName ?? "");
      setSharedProfile(shared);
      ws.setProfiles(profiles);
      const scopes = [...new Set([shared, ...profiles].filter(Boolean))];
      if (!scopes.includes(useWorkspace.getState().selectedProfile)) {
        ws.setSelectedProfile(profiles[0] ?? shared);
      }
    }).catch((cause) => setError(translateError(cause)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    const request = ++catalogRequest.current;
    const profile = ws.selectedProfile;
    // A refresh keeps the current rows on screen until the new ones arrive.
    if (!profile || profile !== loadedProfile.current) {
      ws.setTables([]);
      setRowCounts({});
    }
    loadedProfile.current = profile;
    if (!profile) {
      setLoading(false);
      setError("");
      return;
    }
    const isCurrent = () => request === catalogRequest.current && selectedProfileRef.current === profile;
    setLoading(true);
    setError("");
    try {
      const res = await api.getTableCatalog(profile);
      if (!isCurrent()) return;
      const tables = res.tables ?? res ?? [];
      ws.setTables(tables);
      const visible = showSystemRef.current ? tables : tables.filter((t: any) => !isLockedTable(t));
      void loadRowCounts(visible, profile, isCurrent);
    } catch (e: any) {
      if (!isCurrent()) return;
      ws.setTables([]);
      setError(translateError(e));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    return () => { catalogRequest.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.selectedProfile]);

  useEffect(() => {
    if (!showSystem) return;
    const request = catalogRequest.current;
    const profile = selectedProfileRef.current;
    if (!profile) return;
    const lockedTables = (ws.tables as any[]).filter(isLockedTable);
    if (lockedTables.length === 0) return;
    void loadRowCounts(lockedTables, profile, () => catalogRequest.current === request);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSystem]);

  async function loadRowCounts(tables: any[], selectedProfile: string, isCurrent: () => boolean) {
    let next = 0;
    async function worker() {
      while (isCurrent() && next < tables.length) {
        const table = tables[next++];
        const name = table.name ?? table.table_name ?? table.id;
        const resolution = tableProfile(table, selectedProfile);
        const key = JSON.stringify([resolution.profile, name]);
        let result: { count?: number; error?: string };
        try {
          if (resolution.conflict || resolution.malformed) {
            throw new Error(profileMetadataError(name, resolution));
          }
          result = { count: await api.getRecordCount(resolution.profile, name) };
        } catch (cause) {
          result = { error: translateError(cause) };
        }
        if (isCurrent()) setRowCounts((counts) => ({ ...counts, [key]: result }));
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, tables.length) }, () => worker()));
  }

  function renderRowCount(profile: string, name: string) {
    const result = rowCounts[JSON.stringify([profile, name])];
    if (!result) return <span className="text-muted-foreground">{tr("msg-loading")}</span>;
    if (result.error) return <span className="text-destructive-text" title={result.error}>{tr("msg-error")}</span>;
    return result.count;
  }

  async function openInspection(table: any, tab = "inspect") {
    const name = table.name ?? table.table_name ?? table.id;
    const resolution = tableProfile(table, ws.selectedProfile);
    if (resolution.conflict || resolution.malformed) {
      setError(profileMetadataError(name, resolution));
      return;
    }
    if (!await confirmDiscardUnsavedChanges()) return;
    ws.setSelectedTable(name, resolution.profile);
    const params = new URLSearchParams({ table: name, profile: resolution.profile });
    nav(`${tab === "settings" ? "/table-settings/data-entry" : "/admin"}?${params}`);
  }

  async function openRecord(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profileResolution = tableProfile(table, ws.selectedProfile);
    if (profileResolution.conflict || profileResolution.malformed) {
      setError(profileMetadataError(name, profileResolution));
      return;
    }
    const profile = profileResolution.profile;
    if (!await confirmDiscardUnsavedChanges()) return;
    ws.setSelectedTable(name, profile);
    ws.openRecordBuffer(profile, name);
    nav("/record");
  }

  const visible = (ws.tables as any[]).filter((t) => showSystem || !isLockedTable(t));
  const hiddenSystemCount = (ws.tables as any[]).length - visible.length;
  const filtered = visible.filter((t) => {
    const name = (t.name ?? t.table_name ?? "").toLowerCase();
    return !q || name.includes(q.toLowerCase());
  });

  const firstLoad = loading && ws.tables.length === 0;
  const emptyProfiles = !ws.selectedProfile;
  const selectedProfileLabel = ws.selectedProfile === sharedProfile ? tr("admin-global-label") : ws.selectedProfile || "—";

  return (
    <PageLayout>
      <PageHeaderRow>
        <PageHeader
          icon={<Table2 className="h-6 w-6 text-primary-text" />}
          title={tr("admin-tables-heading")}
          descriptionClassName="flex flex-wrap items-baseline gap-x-1 text-sm text-muted-foreground"
          description={
            <>
              <span>{tr("msg-browse-tables-in")}</span>
              <span className="font-medium text-foreground">{selectedProfileLabel}</span>
              {!firstLoad && (
                <span className="ml-1 text-xs">· {filtered.length} {tr("msg-table-s")}</span>
              )}
            </>
          }
        />
        <div className="ml-0 flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <RefreshButton label={tr("gui-refresh")} loading={loading} disabled={emptyProfiles} onRefresh={load} />
        </div>
      </PageHeaderRow>

      {emptyProfiles && (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{tr("gui-no-workspace-selected")}</p>
            <p className={uiText.hint}>
              {tr("gui-choose-profile")}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                if (await confirmDiscardUnsavedChanges()) nav("/home");
              }}
            >
              {tr("app-go-home")}
            </Button>
          </CardContent>
        </Card>
      )}

      {error && (
        <ErrorAlert descriptionClassName="break-words whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {!emptyProfiles && (
        <Card>
          <CardHeader className="flex flex-wrap items-stretch gap-2 space-y-0 sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">{tr("gui-catalog")}</CardTitle>
              <CardDescription>
                {firstLoad ? tr("msg-loading") : tr("dynamic-length-table-s", { length: filtered.length })}
                {q ? tr("dynamic-filtered-by-q", { q: q }) : ""}
                {!firstLoad && !showSystem && hiddenSystemCount > 0
                  ? tr("dynamic-system-tables-hidden", { count: hiddenSystemCount })
                  : ""}
              </CardDescription>
            </div>
            <Toolbar className="basis-full items-center">
              <ToolbarGroup>
                <Switch checked={showSystem} onCheckedChange={updateShowSystem} />
                <span
                  className="cursor-pointer select-text whitespace-nowrap text-sm text-muted-foreground"
                  onClick={() => updateShowSystem(!showSystem)}
                >
                  {tr("gui-show-system-tables")}
                </span>
              </ToolbarGroup>
              <ToolbarField grow className="relative">
                <SearchX className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none hidden" />
                <Input
                  placeholder={tr("gui-filter-tables")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="w-full min-w-0"
                />
              </ToolbarField>
            </Toolbar>
          </CardHeader>
          <CardContent>
            {firstLoad ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
                {q ? (
                  <>
                    <p className="text-sm font-medium">{tr("gui-no-tables-match")}</p>
                    <p className={uiText.hint}>
                      {tr("dynamic-no-table-name-contains-q", { q: q })}
                    </p>
                    <Button variant="ghost" size="sm" onClick={() => setQ("")}>{tr("gui-clear-filter")}</Button>
                  </>
                ) : hiddenSystemCount > 0 ? (
                  <>
                    <p className="text-sm font-medium">{tr("gui-only-system-tables")}</p>
                    <Button variant="outline" size="sm" onClick={() => updateShowSystem(true)}>
                      {tr("gui-show-system-tables")}
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium">{tr("gui-no-tables-match")}</p>
                    <p className={uiText.hint}>
                      {tr("msg-this-profile-has-no-tables-yet")}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        if (await confirmDiscardUnsavedChanges()) nav("/create-table");
                      }}
                    >
                      {tr("builder-create-table")}
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="space-y-2 md:hidden">
                  {filtered.map((t: any, i: number) => {
                    const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                    const profile = tableProfile(t, ws.selectedProfile).profile;
                    const tableKind = parseManagedTableKind(t.table_kind ?? t.tableKind);
                    const isLocked = tableKind === ManagedTableKind.SystemLocked;
                    const isGlobal = !!t.global;
                    const isSelected = ws.selectedTable === name && ws.selectedProfileForTable === profile;
                    return (
                      <div
                        key={`${profile}.${name}`}
                        className={`rounded-md border p-3 ${isSelected ? "bg-muted" : ""}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 font-medium">
                            <span className="break-all">{name}</span>
                            {isGlobal && (
                              <Badge variant="secondary" className="text-xs">{tr("gui-global")}</Badge>
                            )}
                            {tableKind !== ManagedTableKind.Dynamic && (
                              <Badge variant="outline" className="text-xs">
                                {tr("table-kind-system")}
                              </Badge>
                            )}
                            {isLocked && (
                              <Badge variant="outline" className="text-xs">
                                {tr("tables-flag-locked")}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 break-all text-xs text-muted-foreground">{profile}</p>
                          <p className="mt-1 text-xs tabular-nums">{tr("tables-row-count")}: {renderRowCount(profile, name)}</p>
                        </div>
                        <div
                          className="layout-cards mt-3 grid gap-1.5"
                          aria-label={tr("table-actions-for", { table: name })}
                        >
                          <Button
                            className="w-full"
                            size="sm"
                            variant="ghost"
                            onClick={() => openInspection(t, "settings")}
                            title={tr("gui-configure-how-this-table-behaves-in-record-carry-rules")}
                          >
                            <Settings2 />
                            {" "}
                            {tr("nav-settings")}
                          </Button>
                          <Button className="w-full" size="sm" variant="secondary" onClick={() => openInspection(t)}>
                            <Eye />
                            {tr("gui-inspect")}
                          </Button>
                          <Button className="w-full" size="sm" onClick={() => openRecord(t)}>
                            <ExternalLink />
                            {tr("gui-open")}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden rounded-md border overflow-hidden md:block">
                  <Table className="min-w-[52rem] table-fixed">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr("td-col-table")}</TableHead>
                        <TableHead className="w-40">{tr("analytics-profile")}</TableHead>
                        <TableHead className="w-36 text-right">{tr("tables-row-count")}</TableHead>
                        <TableHead className="w-96 text-right">{tr("gui-actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((t: any, i: number) => {
                        const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                        const profile = tableProfile(t, ws.selectedProfile).profile;
                        const tableKind = parseManagedTableKind(t.table_kind ?? t.tableKind);
                        const isLocked = tableKind === ManagedTableKind.SystemLocked;
                        const isGlobal = !!t.global;
                        const isSelected = ws.selectedTable === name && ws.selectedProfileForTable === profile;
                        return (
                          <TableRow key={`${profile}.${name}`} className={isSelected ? "bg-muted" : ""}>
                            <TableCell className="break-all font-medium whitespace-normal">
                              <span className="flex flex-wrap items-center gap-2 break-all">
                                <span className="break-all">{name}</span>
                                {isGlobal && (
                                  <Badge variant="secondary" className="text-xs">
                                    {tr("gui-global")}
                                  </Badge>
                                )}
                                {tableKind !== ManagedTableKind.Dynamic && (
                                  <Badge variant="outline" className="text-xs">
                                    {tr("table-kind-system")}
                                  </Badge>
                                )}
                                {isLocked && (
                                  <Badge variant="outline" className="text-xs">
                                    {tr("tables-flag-locked")}
                                  </Badge>
                                )}
                              </span>
                            </TableCell>
                            <TableCell className="break-all text-muted-foreground text-xs whitespace-normal">
                              {profile}
                            </TableCell>
                            <TableCell className={uiTable.numericCell}>
                              {renderRowCount(profile, name)}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openInspection(t, "settings")}
                                  title={tr("gui-configure-how-this-table-behaves-in-record-carry-rules")}
                                >
                                  <Settings2 />
                                  {" "}
                                  {tr("nav-settings")}
                                </Button>
                                <Button size="sm" variant="secondary" onClick={() => openInspection(t)}>
                                  <Eye />
                                  {tr("gui-inspect")}
                                </Button>
                                <Button size="sm" onClick={() => openRecord(t)}>
                                  <ExternalLink />
                                  {tr("gui-open")}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

    </PageLayout>
  );
}
