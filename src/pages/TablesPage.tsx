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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table2, Database, SearchX, RefreshCw, Eye, ExternalLink, Settings2 } from "lucide-react";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";

const SHOW_SYSTEM_KEY = "ui:tablesShowSystem";

function initialShowSystem(): boolean {
  try {
    return localStorage.getItem(SHOW_SYSTEM_KEY) === "true";
  } catch {
    return false;
  }
}

function isSystemTable(table: any): boolean {
  return parseManagedTableKind(table.table_kind ?? table.tableKind) === ManagedTableKind.System;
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
    ws.setTables([]);
    setRowCounts({});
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
      const visible = showSystemRef.current ? tables : tables.filter((t: any) => !isSystemTable(t));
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
    const systemTables = (ws.tables as any[]).filter(isSystemTable);
    if (systemTables.length === 0) return;
    void loadRowCounts(systemTables, profile, () => catalogRequest.current === request);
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
    if (result.error) return <span className="text-destructive" title={result.error}>{tr("msg-error")}</span>;
    return result.count;
  }

  function openInspection(table: any, tab = "inspect") {
    const name = table.name ?? table.table_name ?? table.id;
    const resolution = tableProfile(table, ws.selectedProfile);
    if (resolution.conflict || resolution.malformed) {
      setError(profileMetadataError(name, resolution));
      return;
    }
    if (!confirmDiscardUnsavedChanges()) return;
    ws.setSelectedTable(name, resolution.profile);
    const params = new URLSearchParams({ table: name, profile: resolution.profile });
    nav(`${tab === "settings" ? "/table-settings/data-entry" : "/admin"}?${params}`);
  }

  function openRecord(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profileResolution = tableProfile(table, ws.selectedProfile);
    if (profileResolution.conflict || profileResolution.malformed) {
      setError(profileMetadataError(name, profileResolution));
      return;
    }
    const profile = profileResolution.profile;
    if (!confirmDiscardUnsavedChanges()) return;
    ws.setSelectedTable(name, profile);
    ws.openRecordBuffer(profile, name);
    nav("/record");
  }

  const visible = (ws.tables as any[]).filter((t) => showSystem || !isSystemTable(t));
  const hiddenSystemCount = (ws.tables as any[]).length - visible.length;
  const filtered = visible.filter((t) => {
    const name = (t.name ?? t.table_name ?? "").toLowerCase();
    return !q || name.includes(q.toLowerCase());
  });

  const emptyProfiles = !ws.selectedProfile;
  const profileOptions = [...new Set([sharedProfile, ...ws.profiles].filter(Boolean))];
  const selectedProfileLabel = ws.selectedProfile === sharedProfile ? tr("admin-global-label") : ws.selectedProfile || "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <PageHeader
          icon={<Table2 className="h-6 w-6 text-primary" />}
          title={tr("admin-tables-heading")}
          descriptionClassName="flex flex-wrap items-baseline gap-x-1 text-sm text-muted-foreground"
          description={
            <>
              <span>{tr("msg-browse-tables-in")}</span>
              <span className="font-medium text-foreground">{selectedProfileLabel}</span>
              {!loading && (
                <span className="ml-1 text-xs">· {filtered.length} {tr("msg-table-s")}</span>
              )}
            </>
          }
        />
        <div className="ml-0 flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <div className="w-full sm:w-48">
            <Label className="sr-only">{tr("analytics-profile")}</Label>
            <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder={tr("gui-choose-profile")} />
              </SelectTrigger>
              <SelectContent>
                {profileOptions.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p === sharedProfile ? tr("admin-global-label") : p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={load} disabled={loading || emptyProfiles}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {" "}
            {tr("gui-refresh")}
          </Button>
        </div>
      </div>

      {emptyProfiles && (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{tr("gui-no-workspace-selected")}</p>
            <p className={uiText.hint}>
              {tr("gui-choose-a-profile-on-home-or-create-one-in-design")}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (confirmDiscardUnsavedChanges()) nav("/home");
              }}
            >
              {tr("app-go-home")}
            </Button>
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="break-words whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}

      {!emptyProfiles && (
        <Card>
          <CardHeader className="flex flex-col items-stretch gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">{tr("gui-catalog")}</CardTitle>
              <CardDescription>
                {loading ? tr("msg-loading") : tr("dynamic-length-table-s", { length: filtered.length })}
                {q ? tr("dynamic-filtered-by-q", { q: q }) : ""}
                {!loading && !showSystem && hiddenSystemCount > 0
                  ? tr("dynamic-system-tables-hidden", { count: hiddenSystemCount })
                  : ""}
              </CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="flex shrink-0 items-center gap-2">
                <Switch checked={showSystem} onCheckedChange={updateShowSystem} />
                <span
                  className="cursor-pointer select-none whitespace-nowrap text-sm text-muted-foreground"
                  onClick={() => updateShowSystem(!showSystem)}
                >
                  {tr("gui-show-system-tables")}
                </span>
              </div>
              <div className="relative w-full max-w-none sm:max-w-xs">
                <SearchX className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none hidden" />
                <Input
                  placeholder={tr("gui-filter-tables")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="w-full min-w-0"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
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
                      onClick={() => {
                        if (confirmDiscardUnsavedChanges()) nav("/create-table");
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
                    const isSystem = isSystemTable(t);
                    const isGlobal = !!t.global;
                    const isSelected = ws.selectedTable === name && ws.selectedProfileForTable === profile;
                    return (
                      <div
                        key={`${profile}.${name}`}
                        className={`rounded-md border p-3 ${isSelected ? "bg-muted/60" : ""}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 font-medium">
                            <span className="break-all">{name}</span>
                            {isGlobal && (
                              <Badge variant="secondary" className="text-[10px]">{tr("gui-global")}</Badge>
                            )}
                            {isSystem && (
                              <Badge variant="outline" className="text-[10px]">
                                {tr("column-flag-system")}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 break-all text-xs text-muted-foreground">{profile}</p>
                          <p className="mt-1 text-xs tabular-nums">{tr("tables-row-count")}: {renderRowCount(profile, name)}</p>
                        </div>
                        <div
                          className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3"
                          aria-label={tr("table-actions-for", { table: name })}
                        >
                          <Button
                            className="w-full"
                            size="sm"
                            variant="ghost"
                            onClick={() => openInspection(t, "settings")}
                            title={tr("gui-configure-how-this-table-behaves-in-record-carry-rules")}
                          >
                            <Settings2 className="mr-1 h-3.5 w-3.5" />
                            {" "}
                            {tr("nav-settings")}
                          </Button>
                          <Button className="w-full" size="sm" variant="secondary" onClick={() => openInspection(t)}>
                            <Eye className="mr-1 h-3 w-3" />
                            {tr("gui-inspect")}
                          </Button>
                          <Button className="w-full" size="sm" onClick={() => openRecord(t)}>
                            <ExternalLink className="mr-1 h-3 w-3" />
                            {tr("gui-open")}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden rounded-md border overflow-hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr("td-col-table")}</TableHead>
                        <TableHead>{tr("analytics-profile")}</TableHead>
                        <TableHead className="text-right">{tr("tables-row-count")}</TableHead>
                        <TableHead className="w-[300px] text-right">{tr("gui-actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((t: any, i: number) => {
                        const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                        const profile = tableProfile(t, ws.selectedProfile).profile;
                        const isSystem = isSystemTable(t);
                        const isGlobal = !!t.global;
                        const isSelected = ws.selectedTable === name && ws.selectedProfileForTable === profile;
                        return (
                          <TableRow key={`${profile}.${name}`} className={isSelected ? "bg-muted/60" : ""}>
                            <TableCell className="break-all font-medium whitespace-normal">
                              <span className="flex flex-wrap items-center gap-2 break-all">
                                <span className="break-all">{name}</span>
                                {isGlobal && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    {tr("gui-global")}
                                  </Badge>
                                )}
                                {isSystem && (
                                  <Badge variant="outline" className="text-[10px]">
                                    {tr("column-flag-system")}
                                  </Badge>
                                )}
                              </span>
                            </TableCell>
                            <TableCell className="break-all text-muted-foreground text-xs whitespace-normal">
                              {profile}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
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
                                  <Settings2 className="mr-1 h-3.5 w-3.5" />
                                  {" "}
                                  {tr("nav-settings")}
                                </Button>
                                <Button size="sm" variant="secondary" onClick={() => openInspection(t)}>
                                  <Eye className="mr-1 h-3 w-3" />
                                  {tr("gui-inspect")}
                                </Button>
                                <Button size="sm" onClick={() => openRecord(t)}>
                                  <ExternalLink className="mr-1 h-3 w-3" />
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

    </div>
  );
}
