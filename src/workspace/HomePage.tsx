import { prefetchProfileMetadata, prefetchTableOpen } from "@/records/lib/recordPrefetch";
import { PageLayout } from "@/shared/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { recordsApi } from "@/records/api";
import { useAuth } from "@/auth/store";
import { recordBuffersSettled, useWorkspace, workspaceOwnerKey } from "@/workspace/store";
import { usePinnedTables } from "@/workspace/usePinnedTables";
import { reconcileWorkspaceProfile, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Skeleton } from "@/shared/ui/skeleton";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { exactResponseMatchesTarget, recentRecordsForProfile } from "@/records/lib/recentRecords";
import { recordTabStatus } from "@/records/lib/recordTabStatus";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { tableProfile } from "@/tables/lib/tableTarget";
import { workspaceSharedProfile, workspaceTableName, type WorkspaceSession } from "@/workspace/workspaceCache";
import { Database, Table2, ArrowRight, Layers, History, Star, Plus, CircleAlert, LoaderCircle, FileText } from "lucide-react";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";

function recentKey(target: ExactRecordTarget): string {
  return `${target.profile}\0${target.table}\0${target.id}\0${target.version ?? "current"}`;
}

export default function HomePage() {
  const auth = useAuth();
  const ws = useWorkspace();
  const nav = useNavigate();
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const sharedProfile = workspaceSharedProfile(tree);
  const owner = workspaceOwnerKey(auth.serverId, auth.userId);
  const { pinned, toggle: togglePin, reconcile: reconcilePinned } = usePinnedTables(owner, ws.selectedProfile);
  const catalog = useMemo(() => (ws.selectedProfile ? session?.tableCatalog(ws.selectedProfile) : undefined), [session, ws.selectedProfile]);
  const catalogTables = useWorkspaceResource(catalog);
  const [failure, setFailure] = useState<{ session: WorkspaceSession; error: string }>();
  const [openingRecent, setOpeningRecent] = useState("");
  const [unavailableRecent, setUnavailableRecent] = useState<Record<string, string>>({});
  const profileRequest = useRef(0);

  const loadProfiles = useCallback(async (force = false) => {
    if (!session) return;
    const request = ++profileRequest.current;
    const isCurrent = () => session.isCurrent() && request === profileRequest.current;
    setFailure(undefined);
    try {
      const tree = await session.profileTree.fetch({ force });
      if (!isCurrent() || session.profileTree.get() !== tree) return;
      const availableProfiles = reconcileWorkspaceProfile(tree);
      const recentProfiles = Array.from(new Set(
        useWorkspace.getState().recentRecords
          .map((target) => target.profile)
          .filter((profile) => availableProfiles.has(profile)),
      ));
      const catalogs = await Promise.allSettled(recentProfiles.map((profile) => session.tableCatalog(profile).fetch({ force })));
      if (!isCurrent() || session.profileTree.get() !== tree) return;
      const availableTablesByProfile = new Map<string, Set<string>>();
      catalogs.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        const names = result.value.map(workspaceTableName).filter(Boolean);
        availableTablesByProfile.set(recentProfiles[index], new Set(names));
      });
      useWorkspace.getState().reconcileRecentRecords(availableProfiles, availableTablesByProfile);
    } catch (cause) {
      if (isCurrent() && (force || !session.profileTree.get())) setFailure({ session, error: translateError(cause) });
    }
  }, [session]);

  useEffect(() => {
    void loadProfiles();
    return () => { profileRequest.current += 1; };
  }, [loadProfiles]);

  useEffect(() => {
    if (session && ws.selectedProfile) prefetchProfileMetadata(session, ws.selectedProfile);
  }, [session, ws.selectedProfile]);

  useEffect(() => {
    if (catalog) void catalog.fetch().catch(() => {});
  }, [catalog]);

  const catalogByName = useMemo(() => {
    const map = new Map<string, { name: string; profile: string }>();
    if (!catalogTables || !ws.selectedProfile) return map;
    for (const table of catalogTables) {
      const name = workspaceTableName(table);
      if (!name) continue;
      const resolution = tableProfile(table, ws.selectedProfile);
      if (resolution.conflict || resolution.malformed) continue;
      map.set(name, { name, profile: resolution.profile });
    }
    return map;
  }, [catalogTables, ws.selectedProfile]);

  useEffect(() => {
    if (!catalogTables || !ws.selectedProfile) return;
    reconcilePinned(new Set(catalogByName.keys()));
  }, [catalogByName, catalogTables, reconcilePinned, ws.selectedProfile]);

  const profileOptions = session ? [...new Set([sharedProfile, ...ws.profiles].filter(Boolean))] : [];
  const visibleBuffers = useMemo(
    () => ws.selectedProfile
      ? ws.recordBuffers.filter((buffer) => buffer.profile === ws.selectedProfile)
      : [],
    [ws.recordBuffers, ws.selectedProfile],
  );
  const visibleRecentRecords = useMemo(
    () => recentRecordsForProfile(ws.recentRecords, ws.selectedProfile),
    [ws.recentRecords, ws.selectedProfile],
  );
  const error = failure && failure.session === session ? failure.error : "";
  const loading = !!session && !tree && profileOptions.length === 0 && !error;
  const empty = !loading && profileOptions.length === 0;

  async function selectProfile(profile: string) {
    if (profile === ws.selectedProfile) return;
    if (!await confirmDiscardUnsavedChanges() || !session?.isCurrent()) return;
    ws.setSelectedProfile(profile);
    ws.setSelectedTable("", "");
  }

  async function openPinnedTable(tableName: string, newRecord = false) {
    if (!ws.selectedProfile) return;
    const target = catalogByName.get(tableName) ?? { name: tableName, profile: ws.selectedProfile };
    if (!await confirmDiscardUnsavedChanges() || !session?.isCurrent()) return;
    ws.openRecordBuffer(target.profile, target.name, newRecord);
    await recordBuffersSettled();
    if (!session?.isCurrent()) return;
    nav("/record");
  }

  async function resumeBuffer(key: string) {
    ws.activateRecordBuffer(key);
    await recordBuffersSettled();
    nav("/record");
  }

  async function openRecent(target: ExactRecordTarget) {
    const key = recentKey(target);
    setOpeningRecent(key);
    setUnavailableRecent((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    try {
      const response = target.version
        ? await recordsApi.getRecordVersion(target.profile, target.table, target.id, target.version)
        : await recordsApi.getRecord(target.profile, target.table, target.id);
      if (!exactResponseMatchesTarget(response, target)) throw new Error(tr("msg-the-exact-record-response-did-not-contain-the-requested"));
      if (!await confirmDiscardUnsavedChanges()) return;
      ws.rememberRecord(target.profile, target.table, target.id, target.version, target.label);
      if (!ws.openExactRecord(target.profile, target.table, target.id, target.version)) throw new Error(tr("msg-the-saved-record-metadata-is-malformed"));
      await recordBuffersSettled();
      if (!session?.isCurrent()) return;
      nav("/record");
    } catch (cause: any) {
      setUnavailableRecent((current) => ({ ...current, [key]: translateError(cause) }));
    } finally {
      setOpeningRecent("");
    }
  }

  return (
    <PageLayout>
      <PageHeader
        icon={<Layers className="h-6 w-6 text-primary-text" />}
        title={tr("nav-home")}
        hint="gui-choose-a-workspace-to-browse-its-tables-profiles-are-is"
      />

      {error && (
        <ErrorAlert descriptionClassName="min-w-0 break-words whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      {/* 1. Workspaces (Profiles) */}
      <Card className="max-sm:gap-4 max-sm:py-4">
        <CardHeader className="max-sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary-text" />
              {tr("admin-eyebrow-workspace")}
              <Hint id="gui-profiles-are-isolated-workspaces-tables-live-inside-a-p" />
            </CardTitle>
            {!loading && profileOptions.length > 0 && (
              <Badge variant="secondary">{profileOptions.length} {tr("msg-profile-s-2")}</Badge>
            )}
            <div className="ml-auto">
              <RefreshButton label={tr("gui-refresh")} loading={loading} onRefresh={() => loadProfiles(true)} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 max-sm:px-4">
          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : empty ? (
            <div className="rounded-lg border border-dashed bg-muted p-4 text-center space-y-3 sm:p-8">
              <Table2 className="mx-auto h-10 w-10 text-muted-foreground" />
              <div>
                <p className="flex items-center justify-center gap-1.5 text-sm font-semibold">
                  {tr("gui-no-workspaces-available-yet")}
                  <Hint id="gui-create-a-profile-and-its-first-table-in-design-or-creat" />
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-sm:[&>button]:min-h-10 max-sm:[&>button]:flex-auto">
                <RefreshButton label={tr("gui-refresh")} loading={loading} onRefresh={() => loadProfiles(true)} />
                <Button
                  size="sm"
                  onClick={async () => {
                    if (await confirmDiscardUnsavedChanges()) nav("/create-table");
                  }}
                >
                  {tr("builder-create-table")}
                  <ArrowRight />
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {profileOptions.map((profile) => {
                const active = profile === ws.selectedProfile;
                const displayName = profile === sharedProfile ? tr("admin-global-label") : profile;
                return (
                  <button
                    key={profile}
                    type="button"
                    aria-pressed={active}
                    onMouseEnter={() => prefetchProfileMetadata(session, profile)}
                    onClick={() => void selectProfile(profile)}
                    className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${active ? "border-ring bg-muted" : "bg-card hover:bg-accent hover:text-accent-foreground"}`}
                  >
                    <Database className={`size-4 shrink-0 ${active ? "text-primary-text" : "text-muted-foreground"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{displayName}</p>
                      {profile === sharedProfile && (
                        <p className="truncate text-xs text-muted-foreground">{profile}</p>
                      )}
                    </div>
                    {active && <Badge variant="secondary" className="shrink-0">{tr("home-active-workspace")}</Badge>}
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Open Drafts & Tabs */}
      {!loading && visibleBuffers.length > 0 && (
        <Card className="max-sm:gap-4 max-sm:py-4">
          <CardHeader className="max-sm:px-4">
            <div className="flex items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-4 w-4 text-primary-text" />
                {tr("home-open-drafts-tabs")}
              </CardTitle>
              <Badge variant="secondary">{visibleBuffers.length}</Badge>
            </div>
          </CardHeader>
          <CardContent className="max-sm:px-4">
            <div className="divide-y rounded-md border">
              {visibleBuffers.map((buffer) => {
                const status = recordTabStatus(buffer);
                const idText = buffer.id ? `#${buffer.id}` : tr("record-grid-new-row");
                return (
                  <div key={buffer.key} className="flex items-center gap-3 px-3 py-2.5 sm:flex-wrap">
                    <span className="flex w-4 shrink-0 items-center justify-center">
                      {status === "saving" ? (
                        <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label={tr("record-buffer-saving")} />
                      ) : status === "error" ? (
                        <CircleAlert className="size-4 text-destructive-text" aria-label={tr("record-buffer-save-failed")} />
                      ) : status === "dirty" ? (
                        <span className="size-2 rounded-full bg-warning" aria-label={tr("record-buffer-unsaved")} />
                      ) : (
                        <Table2 className="size-4 text-muted-foreground" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {buffer.label ? `${buffer.label} · ${buffer.table}` : buffer.table}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {buffer.profile} · {idText}
                        {buffer.version ? ` · v${buffer.version}` : ""}
                        {buffer.kept.length > 0 ? ` · +${buffer.kept.length}` : ""}
                      </p>
                    </div>
                    {status === "dirty" && (
                      <Badge variant="outline" className="shrink-0 text-xs text-warning-text">
                        {tr("record-buffer-unsaved")}
                      </Badge>
                    )}
                    {status === "error" && (
                      <Badge variant="outline" className="shrink-0 text-xs text-destructive-text">
                        {tr("record-buffer-save-failed")}
                      </Badge>
                    )}
                    <Button type="button" size="sm" variant="secondary" onClick={() => void resumeBuffer(buffer.key)}>
                      {tr("home-resume-tab")}
                    </Button>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3. Pinned Tables */}
      {!empty && !loading && ws.selectedProfile && (
        <Card className="max-sm:gap-4 max-sm:py-4">
          <CardHeader className="max-sm:px-4">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Star className="h-4 w-4 fill-current text-warning-text" />
                {tr("home-pinned-tables")}
              </CardTitle>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                onClick={async () => {
                  if (await confirmDiscardUnsavedChanges()) nav("/tables");
                }}
              >
                {tr("home-browse-tables")}
                <ArrowRight />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="max-sm:px-4">
            {pinned.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed bg-muted px-4 py-4">
                <p className="min-w-0 flex-1 text-sm text-muted-foreground">{tr("home-pinned-empty")}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    if (await confirmDiscardUnsavedChanges()) nav("/tables");
                  }}
                >
                  <Table2 />
                  {tr("home-browse-tables")}
                </Button>
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {pinned.map((tableName) => {
                  const target = catalogByName.get(tableName) ?? { name: tableName, profile: ws.selectedProfile };
                  const warm = () => prefetchTableOpen(
                    session,
                    target.profile,
                    target.profile === "global" ? ws.selectedProfile || "global" : target.profile,
                    target.name,
                  );
                  return (
                    <div
                      key={`${target.profile}:${target.name}`}
                      onMouseEnter={warm}
                      className="flex min-w-0 flex-col gap-2.5 rounded-lg border bg-card p-3"
                    >
                      <div className="flex items-center gap-2">
                        <Table2 className="size-4 shrink-0 text-primary-text" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={target.name}>{target.name}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="shrink-0 text-warning-text"
                          aria-label={tr("nav-unpin-table", { table: target.name })}
                          title={tr("nav-unpin-table", { table: target.name })}
                          onClick={() => togglePin(tableName)}
                        >
                          <Star className="size-3.5 fill-current" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button type="button" size="sm" className="flex-1" onFocus={warm} onClick={() => void openPinnedTable(tableName, false)}>
                          {tr("gui-open")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={tr("nav-new-record-in-table", { table: target.name })}
                          title={tr("nav-new-record-in-table", { table: target.name })}
                          onClick={() => void openPinnedTable(tableName, true)}
                        >
                          <Plus />
                          {tr("tables-new-record")}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 4. Recent Records */}
      {!loading && visibleRecentRecords.length > 0 && (
        <Card className="max-sm:gap-4 max-sm:py-4">
          <CardHeader className="max-sm:px-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary-text" />
              {tr("gui-continue-working")}
              <Hint id="gui-recently-opened-exact-records-on-this-device" />
            </CardTitle>
          </CardHeader>
          <CardContent className="max-sm:px-4">
            <div className="divide-y rounded-md border">
              {visibleRecentRecords.map((target) => {
                const key = recentKey(target);
                const unavailable = unavailableRecent[key];
                const opening = openingRecent === key;
                const warm = () => prefetchTableOpen(
                  session, target.profile, target.profile === "global" ? ws.selectedProfile || target.profile : target.profile,
                  target.table, { id: target.id, version: target.version },
                );
                return (
                  <div key={key} onMouseEnter={warm} className="flex items-center gap-3 px-3 py-2 sm:flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-medium">
                          {target.label || `${target.table} · #${target.id}`}
                        </p>
                        {target.version && (
                          <Badge variant="outline" className="font-mono text-xs">
                            v{target.version}
                          </Badge>
                        )}
                      </div>
                      <p
                        className={unavailable ? "text-xs text-destructive-text" : "text-xs text-muted-foreground"}
                        title={unavailable || undefined}
                      >
                        {unavailable
                          ? tr("msg-unavailable-or-stale")
                          : `${target.table} · #${target.id} · ${target.profile}`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={unavailable ? "outline" : "ghost"}
                      className={`max-sm:h-10 max-sm:min-w-16 ${unavailable ? "" : "border border-transparent"}`}
                      disabled={!!openingRecent}
                      aria-busy={opening}
                      aria-label={tr(
                        unavailable
                          ? target.version ? "recent-record-retry-saved-version" : "recent-record-retry-current"
                          : target.version ? "recent-record-open-saved-version" : "recent-record-open-current",
                        {
                          profile: target.profile,
                          table: target.table,
                          id: target.id,
                          version: target.version ?? "",
                        },
                      )}
                      onFocus={warm}
                      onClick={() => openRecent(target)}
                    >
                      <span className="inline-grid justify-items-center">
                        <span className={`col-start-1 row-start-1 ${opening || unavailable ? "invisible" : ""}`}>{tr("msg-open")}</span>
                        <span className={`col-start-1 row-start-1 ${opening || !unavailable ? "invisible" : ""}`}>{tr("msg-retry")}</span>
                        <span className={`col-start-1 row-start-1 ${opening ? "" : "invisible"}`}>{tr("msg-checking")}</span>
                      </span>
                    </Button>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </PageLayout>
  );
}
