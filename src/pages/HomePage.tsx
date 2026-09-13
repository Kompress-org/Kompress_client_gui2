import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useWorkspace } from "@/stores/app";
import { canManage, STRUCT_PROFILE } from "@/lib/authz";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { exactResponseMatchesTarget } from "@/lib/forms/recentRecords";
import type { ExactRecordTarget } from "@/lib/forms/openExactRecord";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { Database, RefreshCw, Table2, ArrowRight, Layers, History } from "lucide-react";

function recentKey(target: ExactRecordTarget): string {
  return `${target.profile}\0${target.table}\0${target.id}\0${target.version ?? "current"}`;
}

export default function HomePage() {
  const ws = useWorkspace();
  const auth = useAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileCurrency, setProfileCurrency] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sharedProfile, setSharedProfile] = useState("");
  const [openingRecent, setOpeningRecent] = useState("");
  const [unavailableRecent, setUnavailableRecent] = useState<Record<string, string>>({});
  const profileRequest = useRef(0);

  async function createProfile() {
    if (creating || !confirmDiscardUnsavedChanges()) return;
    setCreating(true);
    setCreateError("");
    try {
      const name = profileName.trim();
      await api.createProfile(name, profileCurrency.trim().toUpperCase() || undefined);
      setCreateOpen(false);
      setProfileName("");
      setProfileCurrency("");
      await loadProfiles();
      ws.setSelectedProfile(name);
    } catch (cause) {
      setCreateError(translateError(cause));
    } finally {
      setCreating(false);
    }
  }

  async function loadProfiles() {
    const request = ++profileRequest.current;
    setLoading(true);
    setError("");
    try {
      const tree: any = await api.getProfileTree();
      const profiles: string[] = (tree.profiles ?? []).map((profile: any) => String(profile.name)).filter(Boolean);
      const shared = String(tree.shared_profile_name ?? tree.sharedProfileName ?? "");
      if (request !== profileRequest.current) return;
      setSharedProfile(shared);
      ws.setProfiles(profiles);
      const scopes = [...new Set([shared, ...profiles].filter(Boolean))];
      if (!scopes.includes(ws.selectedProfile)) ws.setSelectedProfile(profiles[0] ?? shared);

      const availableProfiles = new Set(scopes);
      const recentProfiles = Array.from(new Set(
        useWorkspace.getState().recentRecords
          .map((target) => target.profile)
          .filter((profile) => availableProfiles.has(profile)),
      ));
      const catalogs = await Promise.allSettled(recentProfiles.map((profile) => api.getTableCatalog(profile)));
      if (request !== profileRequest.current) return;
      const availableTablesByProfile = new Map<string, Set<string>>();
      catalogs.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        const rawTables = result.value?.tables ?? result.value;
        if (!Array.isArray(rawTables)) return;
        const names = rawTables
          .map((table: any) => typeof table === "string" ? table : table?.name ?? table?.table_name ?? table?.tableName)
          .filter((name: unknown): name is string => typeof name === "string" && name.length > 0);
        availableTablesByProfile.set(recentProfiles[index], new Set(names));
      });
      useWorkspace.getState().reconcileRecentRecords(availableProfiles, availableTablesByProfile);
    } catch (e: any) {
      if (request !== profileRequest.current) return;
      setError(translateError(e));
    } finally {
      if (request === profileRequest.current) setLoading(false);
    }
  }

  useEffect(() => {
    loadProfiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const profileOptions = [...new Set([sharedProfile, ...ws.profiles].filter(Boolean))];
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
        ? await api.getRecordVersion(target.profile, target.table, target.id, target.version)
        : await api.getRecord(target.profile, target.table, target.id);
      if (!exactResponseMatchesTarget(response, target)) throw new Error(tr("msg-the-exact-record-response-did-not-contain-the-requested"));
      if (!confirmDiscardUnsavedChanges()) return;
      ws.rememberRecord(target.profile, target.table, target.id, target.version);
      if (!ws.openExactRecord(target.profile, target.table, target.id, target.version)) throw new Error(tr("msg-the-saved-record-metadata-is-malformed"));
      nav("/record");
    } catch (cause: any) {
      setUnavailableRecent((current) => ({ ...current, [key]: translateError(cause) }));
    } finally {
      setOpeningRecent("");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Layers className="h-6 w-6 text-primary" />
          {tr("nav-home")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {tr("gui-choose-a-workspace-to-browse-its-tables-profiles-are-is")}
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="min-w-0 break-words whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              {tr("admin-eyebrow-workspace")}
            </CardTitle>
            {!loading && profileOptions.length > 0 && (
              <Badge variant="secondary">{profileOptions.length} {tr("msg-profile-s-2")}</Badge>
            )}
          </div>
          <CardDescription>
            {tr("gui-profiles-are-isolated-workspaces-tables-live-inside-a-p")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManage(auth.permissions, STRUCT_PROFILE) && (
            <Button onClick={() => { setCreateError(""); setCreateOpen(true); }} disabled={creating || loading}>
              {tr("profile-create")}
            </Button>
          )}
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
                  <p className="text-xs text-muted-foreground">{tr("profile-create-name-hint")}</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-profile-currency">{tr("builder-accounting-currency")}</Label>
                  <Input id="new-profile-currency" value={profileCurrency} onChange={(event) => setProfileCurrency(event.target.value.toUpperCase())} pattern="[A-Z]{3}" maxLength={3} placeholder="EUR" disabled={creating} />
                  <p className="text-xs text-muted-foreground">{tr("profile-create-currency-hint")}</p>
                </div>
                {createError && <Alert variant="destructive"><AlertDescription className="break-words whitespace-pre-wrap">{createError}</AlertDescription></Alert>}
                <DialogFooter>
                  <Button type="button" variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>{tr("common-cancel")}</Button>
                  <Button type="submit" disabled={creating || !profileName.trim()}>{tr(creating ? "msg-working" : "profile-create")}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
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
            <div className="rounded-lg border border-dashed bg-muted/20 p-4 text-center space-y-3 sm:p-8">
              <Table2 className="mx-auto h-10 w-10 text-muted-foreground" />
              <div>
                <p className="text-sm font-semibold">{tr("gui-no-workspaces-available-yet")}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {tr("gui-create-a-profile-and-its-first-table-in-design-or-creat")}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="outline" onClick={loadProfiles}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  {tr("gui-refresh")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    if (confirmDiscardUnsavedChanges()) nav("/create-table");
                  }}
                >
                  {tr("builder-create-table")}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2 max-w-sm">
                <Label>{tr("analytics-profile")}</Label>
                <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder={tr("gui-choose-a-workspace")} />
                  </SelectTrigger>
                  <SelectContent>
                    {profileOptions.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p === sharedProfile ? tr("admin-global-label") : p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {ws.selectedProfile && (
                  <p className="text-xs text-muted-foreground">
                    {tr("gui-selected")}
                    <span className="font-medium text-foreground">
                      {ws.selectedProfile === sharedProfile ? tr("admin-global-label") : ws.selectedProfile}
                    </span>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!ws.selectedProfile}
                  onClick={() => {
                    if (confirmDiscardUnsavedChanges()) nav("/tables");
                  }}
                >
                  {tr("gui-open-tables")}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
                <Button variant="outline" onClick={loadProfiles}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  {tr("gui-refresh")}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {!loading && ws.recentRecords.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" />
              {tr("gui-continue-working")}
            </CardTitle>
            <CardDescription>{tr("gui-recently-opened-exact-records-on-this-device")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y rounded-md border">
              {ws.recentRecords.slice(0, 8).map((target) => {
                const key = recentKey(target);
                const unavailable = unavailableRecent[key];
                const opening = openingRecent === key;
                return (
                  <div key={key} className="flex flex-wrap items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-all text-sm font-medium">
                        {target.profile}
                        {" / "}
                        {target.table}
                        {" / #"}
                        {target.id}
                      </p>
                      <p
                        className={unavailable ? tr("msg-text-xs-text-destructive") : tr("msg-text-xs-text-muted-foreground")}
                        title={unavailable || undefined}
                      >
                        {unavailable
                          ? tr("msg-unavailable-or-stale")
                          : target.version
                            ? tr("dynamic-archived-v-version", { version: target.version })
                            : tr("msg-current")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={unavailable ? "outline" : "ghost"}
                      disabled={!!openingRecent}
                      aria-label={tr(
                        unavailable
                          ? target.version ? "recent-record-retry-archived" : "recent-record-retry-current"
                          : target.version ? "recent-record-open-archived" : "recent-record-open-current",
                        {
                          profile: target.profile,
                          table: target.table,
                          id: target.id,
                          version: target.version ?? ""
                        }
                      )}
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
        <Card className="bg-muted/20">
          <CardContent className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <Table2 className="h-4 w-4 text-muted-foreground" />
            <span className="min-w-0 break-words">
              {tr("gui-next-browse")}
              <span className="font-medium">{ws.selectedProfile}</span>
              {tr("gui-on-tables-then-open-a-record")}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="ml-0 sm:ml-auto"
              onClick={() => {
                if (confirmDiscardUnsavedChanges()) nav("/tables");
              }}
            >
              {tr("gui-go-to-tables")}
              <ArrowRight className="ml-1 h-3 w-3" />
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
