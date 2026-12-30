import { prefetchTableMetadata, prefetchTableOpen } from "@/records/lib/recordPrefetch";
import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { Toolbar, ToolbarField, ToolbarGroup } from "@/shared/layout/Toolbar";
import { ManagedTableKind, parseManagedTableKind } from "@/shared/utils/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { recordBuffersSettled, useWorkspace, workspaceOwnerKey } from "@/workspace/store";
import { usePinnedTables } from "@/workspace/usePinnedTables";
import { reconcileWorkspaceProfile, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Switch } from "@/shared/ui/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Table2, Database, SearchX, Eye, ExternalLink, Settings2, Star, Plus, MoreHorizontal, QrCode, ChevronRight } from "lucide-react";
import { permitsTable } from "@/auth/authz";
import { isTableQrEnabled } from "@/qr_scan/lib/qrTableConfig";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { tableProfile, profileMetadataError } from "@/tables/lib/tableTarget";
import { useTableFinder } from "@/tables/finder/useTableFinder";
import { TableLabel } from "@/tables/finder/TableLabel";
import { TableMapAction, useTableMap } from "@/records/recordMap/TableMapAction";
import type { FinderEntry, TableRow as FinderRow } from "@/tables/finder/tableGroups";
import { workspaceSharedProfile, workspaceTableName, type WorkspaceSession, type WorkspaceTable } from "@/workspace/workspaceCache";
import { uiText } from "@/shared/utils/uiText";
import { uiTable } from "@/shared/utils/uiTable";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";

const SHOW_SYSTEM_KEY = "ui:tablesShowSystem";

function initialShowSystem(): boolean {
  try {
    return localStorage.getItem(SHOW_SYSTEM_KEY) === "true";
  } catch {
    return false;
  }
}

// Editable system tables stay in the list; only locked ones hide behind the toggle.
function isLockedTable(table: WorkspaceTable): boolean {
  return parseManagedTableKind(table.table_kind ?? table.tableKind) === ManagedTableKind.SystemLocked;
}

function RowCount({ session, profile, name, error }: { session: WorkspaceSession | null; profile: string; name: string; error?: string }) {
  const resource = useMemo(() => session?.recordCount(profile, name), [session, profile, name]);
  const count = useWorkspaceResource(resource);
  if (count !== undefined) return count;
  if (error) return <span className="text-destructive-text" title={error}>{tr("msg-error")}</span>;
  return <span className="text-muted-foreground">{tr("msg-loading")}</span>;
}

function GroupHeading({ row, disabled, onToggle }: {
  row: Extract<FinderRow<FinderEntry>, { kind: "group" }>; disabled: boolean; onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-11"
      aria-expanded={row.open}
      disabled={disabled}
      onClick={onToggle}
    >
      <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${row.open ? "rotate-90" : ""}`} />
      {row.group.kind === "pinned" && <Star className="size-4 shrink-0 fill-current text-warning-text" />}
      <span className="min-w-0 break-words">{row.group.label}</span>
      <span className="text-xs font-normal text-muted-foreground tabular-nums">{row.count}</span>
    </button>
  );
}

export default function TablesPage() {
  const auth = useAuth();
  const ws = useWorkspace();
  const nav = useNavigate();
  const profile = ws.selectedProfile;
  const owner = workspaceOwnerKey(auth.serverId, auth.userId);
  const { pinned, isPinned, toggle: togglePin, reconcile: reconcilePinned } = usePinnedTables(owner, profile);
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const sharedProfile = workspaceSharedProfile(tree);
  const catalog = useMemo(() => profile ? session?.tableCatalog(profile) : undefined, [session, profile]);
  const tables = useWorkspaceResource(catalog);
  const [error, setError] = useState("");
  const [catalogFailure, setCatalogFailure] = useState<{ catalog: typeof catalog; error: string }>();
  const [q, setQ] = useState("");
  const catalogRequest = useRef(0);
  const [showSystem, setShowSystem] = useState(initialShowSystem);
  const visible = useMemo(() => (tables ?? []).filter((table) => showSystem || !isLockedTable(table)), [tables, showSystem]);
  const [countRefresh, setCountRefresh] = useState(0);
  const countRequests = useMemo(() => new Map<string, Promise<number>>(), [catalog, countRefresh]);
  const [countFailures, setCountFailures] = useState<{ requests: typeof countRequests; errors: Record<string, string> }>();

  useEffect(() => {
    if (!tables || !profile) return;
    reconcilePinned(new Set(tables.map(workspaceTableName).filter(Boolean)));
  }, [profile, reconcilePinned, tables]);

  function updateShowSystem(next: boolean) {
    setShowSystem(next);
    try {
      localStorage.setItem(SHOW_SYSTEM_KEY, String(next));
    } catch {}
  }

  useEffect(() => {
    if (!session) return;
    let active = true;
    void session.profileTree.fetch({ force: true }).then((tree) => {
      if (active && session.isCurrent() && session.profileTree.get() === tree) reconcileWorkspaceProfile(tree);
    }).catch((cause) => {
      if (active && session.isCurrent() && !session.profileTree.get()) setError(translateError(cause));
    });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (session && profile) void session.profileDetails(profile).fetch().catch(() => {});
  }, [session, profile]);

  const load = useCallback(async (manual = false) => {
    if (!catalog || !session) return;
    const request = ++catalogRequest.current;
    const isCurrent = () => request === catalogRequest.current && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    setError("");
    setCatalogFailure(undefined);
    if (manual) setCountRefresh((revision) => revision + 1);
    try {
      await catalog.fetch({ force: manual });
    } catch (cause) {
      if (isCurrent() && (manual || catalog.get() === undefined)) {
        setCatalogFailure({ catalog, error: translateError(cause) });
      }
    }
  }, [catalog, session, profile]);

  useEffect(() => {
    void load();
    return () => { catalogRequest.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!session || !profile) return;
    let active = true;
    const isCurrent = () => active && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    let next = 0;
    const worker = async () => {
      while (isCurrent() && next < visible.length) {
        const table = visible[next++];
        const name = workspaceTableName(table);
        const resolution = tableProfile(table, profile);
        if (!name || resolution.conflict || resolution.malformed) continue;
        const key = JSON.stringify([resolution.profile, name]);
        const resource = session.recordCount(resolution.profile, name);
        const pending = countRequests.get(key) ?? resource.fetch({ force: true });
        countRequests.set(key, pending);
        try {
          await pending;
        } catch (cause) {
          if (isCurrent() && resource.get() === undefined) {
            const error = translateError(cause);
            setCountFailures((current) => ({ requests: countRequests,
              errors: { ...(current?.requests === countRequests ? current.errors : {}), [key]: error } }));
          }
        }
      }
    };
    for (let i = 0; i < Math.min(4, visible.length); i++) void worker();
    return () => { active = false; };
  }, [session, profile, visible, countRequests]);

  function renderRowCount(resolution: ReturnType<typeof tableProfile>, name: string) {
    if (resolution.conflict || resolution.malformed) {
      return <span className="text-destructive-text" title={profileMetadataError(name, resolution)}>{tr("msg-error")}</span>;
    }
    const key = JSON.stringify([resolution.profile, name]);
    const error = countFailures?.requests === countRequests ? countFailures.errors[key] : undefined;
    return <RowCount session={session} profile={resolution.profile} name={name} error={error} />;
  }

  function prefetch(name: string, resolution: ReturnType<typeof tableProfile>, open: boolean) {
    if (!name || resolution.conflict || resolution.malformed) return;
    (open ? prefetchTableOpen : prefetchTableMetadata)(
      session, resolution.profile, resolution.profile === "global" ? profile : resolution.profile, name,
    );
  }

  async function openInspection(table: WorkspaceTable, tab = "inspect") {
    const name = workspaceTableName(table);
    const resolution = tableProfile(table, ws.selectedProfile);
    if (resolution.conflict || resolution.malformed) {
      setError(profileMetadataError(name, resolution));
      return;
    }
    if (!await confirmDiscardUnsavedChanges() || !session?.isCurrent()) return;
    ws.setSelectedTable(name, resolution.profile);
    const params = new URLSearchParams({ table: name, profile: resolution.profile });
    nav(`${tab === "settings" ? "/table-settings/data-entry" : "/admin"}?${params}`);
  }

  async function openRecord(table: WorkspaceTable, newRecord = false) {
    const name = workspaceTableName(table);
    const profileResolution = tableProfile(table, ws.selectedProfile);
    if (profileResolution.conflict || profileResolution.malformed) {
      setError(profileMetadataError(name, profileResolution));
      return;
    }
    const targetProfile = profileResolution.profile;
    if (!await confirmDiscardUnsavedChanges() || !session?.isCurrent()) return;
    ws.setSelectedTable(name, targetProfile);
    ws.openRecordBuffer(targetProfile, name, newRecord);
    await recordBuffersSettled();
    if (!session?.isCurrent()) return;
    nav("/record");
  }

  const hiddenSystemCount = (tables?.length ?? 0) - visible.length;
  const entries = useMemo(() => visible.map((table, i): FinderEntry => (
    { name: workspaceTableName(table) || `table-${i}`, profile: tableProfile(table, profile).profile, table })), [visible, profile]);
  const { rows, found, searching, toggle: toggleGroup } = useTableFinder("page", entries, q, pinned);
  const { openTableMap, tableMap } = useTableMap(profile);

  const catalogError = catalogFailure?.catalog === catalog ? catalogFailure?.error : undefined;
  const firstLoad = !!catalog && tables === undefined && !catalogError;
  const catalogDescription = [
    firstLoad ? tr("msg-loading") : tr("dynamic-length-table-s", { length: found }),
    q ? tr("dynamic-filtered-by-q", { q }) : "",
    !firstLoad && !showSystem && hiddenSystemCount > 0
      ? tr("dynamic-system-tables-hidden", { count: hiddenSystemCount }) : "",
  ].join("");
  const showCatalogSkeleton = useDeferredLoading(firstLoad);
  const emptyProfiles = !ws.selectedProfile;
  const selectedProfileLabel = ws.selectedProfile === sharedProfile ? tr("admin-global-label") : ws.selectedProfile || "—";

  return (
    <PageLayout>
      {tableMap}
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
                <span className="ml-1 text-xs">· {found} {tr("msg-table-s")}</span>
              )}
            </>
          }
        />
        <div className="ml-0 flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <RefreshButton loading={firstLoad} disabled={emptyProfiles} onRefresh={() => load(true)} />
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

      {(catalogError || error) && (
        <ErrorAlert descriptionClassName="break-words whitespace-pre-wrap">{catalogError || error}</ErrorAlert>
      )}

      {!emptyProfiles && (
        <Card>
          <CardHeader className="flex flex-wrap items-stretch gap-2 space-y-0 max-sm:px-4 sm:items-center sm:justify-between">
            <div className="min-w-0 max-w-full">
              <CardTitle className="text-base">{tr("gui-catalog")}</CardTitle>
              <CardDescription className="truncate" title={catalogDescription}>
                {catalogDescription}
              </CardDescription>
            </div>
            <Toolbar className="basis-full items-center">
              <ToolbarGroup className="max-sm:min-h-9 max-sm:shrink">
                <Switch checked={showSystem} onCheckedChange={updateShowSystem} />
                <span
                  className="cursor-pointer select-text whitespace-nowrap text-sm text-muted-foreground max-sm:whitespace-normal"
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
                  enterKeyHint="search"
                  className="w-full min-w-0 max-sm:min-h-11"
                />
              </ToolbarField>
            </Toolbar>
          </CardHeader>
          <CardContent className="max-sm:px-4">
            {firstLoad ? showCatalogSkeleton && (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : rows.length === 0 ? (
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
                <ul className="space-y-2 md:hidden" aria-label={tr("admin-tables-heading")}>
                  {rows.map((row) => {
                    if (row.kind === "group") {
                      return <li key={row.key}><GroupHeading row={row} disabled={searching} onToggle={() => toggleGroup(row)} /></li>;
                    }
                    const { name, table: t } = row.table.entry;
                    const tableName = workspaceTableName(t);
                    const resolution = tableProfile(t, ws.selectedProfile);
                    const targetProfile = resolution.profile;
                    const warmOpen = () => prefetch(tableName, resolution, true);
                    const warmMetadata = () => prefetch(tableName, resolution, false);
                    const tableKind = parseManagedTableKind(t.table_kind ?? t.tableKind);
                    const isLocked = tableKind === ManagedTableKind.SystemLocked;
                    const isGlobal = !!t.global;
                    const isSelected = ws.selectedTable === name && ws.selectedProfileForTable === targetProfile;
                    const pinnedNow = isPinned(tableName);
                    const showPinnedBadge = pinnedNow && !searching;
                    return (
                      <li
                        key={row.key}
                        onMouseEnter={warmOpen}
                        className={`min-w-0 rounded-lg border p-3 ${isSelected ? "border-ring bg-muted" : "bg-card"}`}
                      >
                        <div className="flex min-w-0 items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium leading-snug"><TableLabel name={name} column={row.match.column} /></p>
                            <p className="mt-0.5 break-all text-xs text-muted-foreground">{targetProfile}</p>
                          </div>
                          {!resolution.conflict && !resolution.malformed && (
                            <TableMapAction profile={targetProfile} table={tableName} onOpen={openTableMap} className="size-9" />
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className={`size-9 shrink-0 ${pinnedNow ? "text-warning-text" : "text-muted-foreground"}`}
                            aria-label={tr(pinnedNow ? "nav-unpin-table" : "nav-pin-table", { table: name })}
                            aria-pressed={pinnedNow}
                            onClick={() => togglePin(tableName)}
                          >
                            <Star className={`size-4 ${pinnedNow ? "fill-current" : ""}`} />
                          </Button>
                          <div className="max-w-[45%] shrink-0 text-right">
                            <p className="text-sm font-medium tabular-nums">{renderRowCount(resolution, name)}</p>
                            <p className="text-[11px] leading-tight text-muted-foreground">{tr("tables-row-count")}</p>
                          </div>
                        </div>
                        {(showPinnedBadge || isGlobal || tableKind !== ManagedTableKind.Dynamic || isLocked) && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {showPinnedBadge && (
                              <Badge variant="secondary" className="text-xs text-warning-text">{tr("tables-pinned-badge")}</Badge>
                            )}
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
                        )}
                        <div
                          role="group"
                          className="mt-3 grid grid-cols-3 gap-1.5"
                          aria-label={tr("table-actions-for", { table: name })}
                        >
                          <Button
                            className="h-auto min-h-11 w-full min-w-0 flex-col gap-0.5 whitespace-normal px-1 py-1.5 text-xs leading-tight has-[>svg]:px-1"
                            variant="ghost"
                            onMouseEnter={warmMetadata}
                            onFocus={warmMetadata}
                            onClick={() => openInspection(t, "settings")}
                            title={tr("gui-configure-how-this-table-behaves-in-record-carry-rules")}
                          >
                            <Settings2 />
                            <span className="max-w-full break-words">{tr("nav-settings")}</span>
                          </Button>
                          <Button
                            className="h-auto min-h-11 w-full min-w-0 flex-col gap-0.5 whitespace-normal px-1 py-1.5 text-xs leading-tight has-[>svg]:px-1"
                            variant="secondary"
                            onMouseEnter={warmMetadata}
                            onFocus={warmMetadata}
                            onClick={() => openInspection(t)}
                          >
                            <Eye />
                            <span className="max-w-full break-words">{tr("gui-inspect")}</span>
                          </Button>
                          <Button
                            className="h-auto min-h-11 w-full min-w-0 flex-col gap-0.5 whitespace-normal px-1 py-1.5 text-xs leading-tight has-[>svg]:px-1"
                            onMouseEnter={warmOpen}
                            onFocus={warmOpen}
                            onClick={() => void openRecord(t)}
                          >
                            <ExternalLink />
                            <span className="max-w-full break-words">{tr("gui-open")}</span>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="hidden rounded-md border overflow-hidden md:block">
                  <Table className="min-w-[46rem] table-fixed">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr("td-col-table")}</TableHead>
                        <TableHead className="w-40">{tr("analytics-profile")}</TableHead>
                        <TableHead className="w-32 text-right">{tr("tables-row-count")}</TableHead>
                        <TableHead className="w-60 text-right">{tr("gui-actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((row) => {
                        if (row.kind === "group") {
                          return (
                            <TableRow key={row.key} className="bg-muted/50 hover:bg-muted/50">
                              <TableCell colSpan={4} className="p-0">
                                <GroupHeading row={row} disabled={searching} onToggle={() => toggleGroup(row)} />
                              </TableCell>
                            </TableRow>
                          );
                        }
                        const { name, table: t } = row.table.entry;
                        const tableName = workspaceTableName(t);
                        const resolution = tableProfile(t, ws.selectedProfile);
                        const targetProfile = resolution.profile;
                        const warmOpen = () => prefetch(tableName, resolution, true);
                        const warmMetadata = () => prefetch(tableName, resolution, false);
                        const tableKind = parseManagedTableKind(t.table_kind ?? t.tableKind);
                        const isLocked = tableKind === ManagedTableKind.SystemLocked;
                        const isGlobal = !!t.global;
                        const qrAllowed = isTableQrEnabled(t) && permitsTable(auth.permissions, targetProfile, name, "insert");
                        const isSelected = ws.selectedTable === name && ws.selectedProfileForTable === targetProfile;
                        const pinnedNow = isPinned(tableName);
                        return (
                          <TableRow
                            key={row.key}
                            onMouseEnter={warmOpen}
                            onClick={(event) => {
                              if (event.target instanceof Element && event.target.closest("button, a, [role='menu'], [role='menuitem']")) return;
                              void openRecord(t);
                            }}
                            className={`cursor-pointer ${isSelected ? "bg-muted" : ""}`}
                          >
                            <TableCell className={`break-words font-medium whitespace-normal ${row.grouped ? "pl-8" : ""}`}>
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="min-w-0 break-words"><TableLabel name={name} column={row.match.column} /></span>
                                {!resolution.conflict && !resolution.malformed && (
                                  <TableMapAction profile={targetProfile} table={tableName} onOpen={openTableMap} className="size-8" />
                                )}
                                {pinnedNow && (
                                  <Badge variant="secondary" className="text-xs text-warning-text">
                                    {tr("tables-pinned-badge")}
                                  </Badge>
                                )}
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
                                {qrAllowed && (
                                  <Badge variant="outline" className="gap-1 text-xs">
                                    <QrCode className="size-3" />
                                    QR
                                  </Badge>
                                )}
                              </span>
                            </TableCell>
                            <TableCell className="break-all text-muted-foreground text-xs whitespace-normal">
                              {targetProfile}
                            </TableCell>
                            <TableCell className={uiTable.numericCell}>
                              {renderRowCount(resolution, name)}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  className={pinnedNow ? "text-warning-text" : "text-muted-foreground"}
                                  aria-label={tr(pinnedNow ? "nav-unpin-table" : "nav-pin-table", { table: name })}
                                  title={tr(pinnedNow ? "nav-unpin-table" : "nav-pin-table", { table: name })}
                                  aria-pressed={pinnedNow}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    togglePin(tableName);
                                  }}
                                >
                                  <Star className={`size-4 ${pinnedNow ? "fill-current" : ""}`} />
                                </Button>
                                {qrAllowed && (
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    aria-label={tr("qr-scan-action")}
                                    title={tr("qr-scan-action")}
                                    onClick={async (event) => {
                                      event.stopPropagation();
                                      if (!await confirmDiscardUnsavedChanges()) return;
                                      nav(`/qr-scan?${new URLSearchParams({ profile: targetProfile, table: name })}`);
                                    }}
                                  >
                                    <QrCode className="size-4" />
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onMouseEnter={warmOpen}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void openRecord(t, true);
                                  }}
                                  title={tr("nav-new-record-in-table", { table: name })}
                                >
                                  <Plus />
                                  {tr("tables-new-record")}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  onMouseEnter={warmOpen}
                                  onFocus={warmOpen}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void openRecord(t, false);
                                  }}
                                >
                                  <ExternalLink />
                                  {tr("gui-open")}
                                </Button>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      onMouseEnter={warmMetadata}
                                      onFocus={warmMetadata}
                                      onClick={(event) => event.stopPropagation()}
                                      aria-label={tr("tables-more-actions", { table: name })}
                                      title={tr("tables-more-actions", { table: name })}
                                    >
                                      <MoreHorizontal className="size-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem onSelect={() => void openInspection(t)}>
                                      <Eye />
                                      {tr("gui-inspect")}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => void openInspection(t, "settings")}>
                                      <Settings2 />
                                      {tr("nav-settings")}
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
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
