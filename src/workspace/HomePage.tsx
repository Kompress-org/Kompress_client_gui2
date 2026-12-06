import { prefetchProfileMetadata, prefetchTableOpen } from "@/records/lib/recordPrefetch";
import { PageLayout } from "@/shared/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { recordsApi } from "@/records/api";
import { recordBuffersSettled, useWorkspace } from "@/workspace/store";
import { reconcileWorkspaceProfile, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Skeleton } from "@/shared/ui/skeleton";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { exactResponseMatchesTarget } from "@/records/lib/recentRecords";
import type { ExactRecordTarget } from "@/records/lib/openExactRecord";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { workspaceSharedProfile, workspaceTableName, type WorkspaceSession } from "@/workspace/workspaceCache";
import { Database, Table2, ArrowRight, Layers, History } from "lucide-react";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";

function recentKey(target: ExactRecordTarget): string {
  return `${target.profile}\0${target.table}\0${target.id}\0${target.version ?? "current"}`;
}

export default function HomePage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const session = useWorkspaceSession();
  const tree = useWorkspaceResource(session?.profileTree);
  const sharedProfile = workspaceSharedProfile(tree);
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

  const profileOptions = session ? [...new Set([sharedProfile, ...ws.profiles].filter(Boolean))] : [];
  const error = failure && failure.session === session ? failure.error : "";
  const loading = !!session && !tree && profileOptions.length === 0 && !error;
  const empty = !loading && profileOptions.length === 0;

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
      ws.rememberRecord(target.profile, target.table, target.id, target.version);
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
          </div>
        </CardHeader>
        <CardContent className="space-y-4 max-sm:px-4">
          {loading ? (
            <div className="space-y-3 max-w-sm">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-10 w-full" />
              <div className="flex gap-2">
                <Skeleton className="h-9 w-28" />
                <Skeleton className="h-9 w-24" />
              </div>
            </div>
          ) : empty ? (
            <div className="rounded-lg border border-dashed bg-muted p-4 text-center space-y-3 sm:p-8">
              <Table2 className="mx-auto h-10 w-10 text-muted-foreground" />
              <div>
                <p className="flex items-center justify-center gap-1.5 text-sm font-semibold">{tr("gui-no-workspaces-available-yet")}<Hint id="gui-create-a-profile-and-its-first-table-in-design-or-creat" /></p>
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
            <>
              <div className="flex flex-wrap gap-2 max-sm:[&>button]:min-h-10">
                <Button
                  className="max-sm:flex-1"
                  disabled={!ws.selectedProfile}
                  onClick={async () => {
                    if (await confirmDiscardUnsavedChanges()) nav("/tables");
                  }}
                >
                  {tr("gui-open-tables")}
                  <ArrowRight />
                </Button>
                <RefreshButton label={tr("gui-refresh")} loading={loading} onRefresh={() => loadProfiles(true)} />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {!loading && ws.recentRecords.length > 0 && (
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
              {ws.recentRecords.slice(0, 8).map((target) => {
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
                      <p className="break-all text-sm font-medium">
                        {target.profile}
                        {" / "}
                        {target.table}
                        {" / #"}
                        {target.id}
                      </p>
                      <p
                        className={unavailable ? "text-xs text-destructive-text" : "text-xs text-muted-foreground"}
                        title={unavailable || undefined}
                      >
                        {unavailable
                          ? tr("msg-unavailable-or-stale")
                          : target.version
                            ? tr("dynamic-saved-version", { version: target.version })
                            : tr("msg-current")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={unavailable ? "outline" : "ghost"}
                      className="max-sm:h-10 max-sm:min-w-16"
                      disabled={!!openingRecent}
                      aria-label={tr(
                        unavailable
                          ? target.version ? "recent-record-retry-saved-version" : "recent-record-retry-current"
                          : target.version ? "recent-record-open-saved-version" : "recent-record-open-current",
                        {
                          profile: target.profile,
                          table: target.table,
                          id: target.id,
                          version: target.version ?? ""
                        }
                      )}
                      onFocus={warm}
                      onClick={() => openRecent(target)}
                    >
                      {opening ? tr("msg-checking") : unavailable ? tr("msg-retry") : tr("msg-open")}
                    </Button>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {!empty && !loading && ws.selectedProfile && (
        <Card className="py-3">
          <CardContent className="flex flex-wrap items-center gap-2 text-sm max-sm:px-4">
            <Table2 className="h-4 w-4 text-muted-foreground" />
            <span className="min-w-0 break-words">
              {tr("gui-next-browse")} {" "}
              <span className="font-medium">{ws.selectedProfile}</span>
              {" "}{tr("gui-on-tables-then-open-a-record")}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="ml-0 max-sm:h-10 max-sm:w-full max-sm:justify-center sm:ml-auto"
              onClick={async () => {
                if (await confirmDiscardUnsavedChanges()) nav("/tables");
              }}
            >
              {tr("gui-go-to-tables")}
              <ArrowRight />
            </Button>
          </CardContent>
        </Card>
      )}
    </PageLayout>
  );
}
