import { translate as uiMessage } from "../i18n";
import { PageLayout } from "@/shared/layout/PageLayout";
import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Link } from "react-router-dom";
import { registryReviewPath, type CompanyUpdates } from "@/records/useCompanyUpdates";
import { diagnosticsApi, type PgBackRestSettings } from "@/diagnostics/api";
import { translate as tr, translateError, translateSystemMessage } from "@/i18n";
import { canManage, canManageBackup, STRUCT_PROFILE, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { TabsContent } from "@/shared/ui/tabs";
import { ChevronDown, Database, DatabaseBackup, FileArchive, HeartPulse, RefreshCw, ServerCog, Upload, Workflow } from "lucide-react";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Placeholder } from "@/shared/layout/Placeholder";
import { databaseCreationReview, isManagedDatabaseName } from "./databaseCreation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { SearchIndexCard } from "@/diagnostics/components/SearchIndexCard";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { confirmDisablePgBackRest } from "./confirmDisablePgBackRest";

type CompanyFeedProgress = {
  step: "full_export" | "daily_files" | "tax_list" | "cz_file" | "cz_changes";
  done: number;
  total: number;
  started_at: string;
};
type CompanyFeedStatus = {
  feed: "rpo" | "vat" | "tax" | "cz_file" | "cz_changes" | "cz_legal_forms";
  last_batch: number | null;
  data_date: string;
  full_export_on: string;
  succeeded_at: string | null;
  failed_at: string | null;
  error: string;
  records: number;
  lookup_rows: number;
  removed: number;
  unnamed: number;
  invalid: number;
  ambiguous: number;
  unreadable: number;
  unreadable_records: { rpo_id: string; exported_on: string; error: string }[];
  progress: CompanyFeedProgress | null;
};
type CompanySyncState = "ok" | "working" | "not_loaded" | "stuck" | "failed" | "outdated" | "unreadable" | "unavailable";
type CompanySyncStatus = { state: CompanySyncState; feeds: CompanyFeedStatus[]; last_activity_at: string | null; error: string };

type Health = {
  endpoint: string;
  local_dump_copy_available: boolean;
  server_version: string;
  database_name: string;
  database_healthy: boolean;
  archive_transfers: { database_name: string; healthy: boolean; pending: number; oldest_age_seconds: number; last_error: string } | null;
  search_enabled: boolean;
  search_ready: boolean;
  search_healthy: boolean;
  search_pending_jobs: number;
  search_retrying_jobs: number;
  search_errors: SearchIndexError[];
  ecb_healthy: boolean;
  ecb_status: string;
  sk_companies: CompanySyncStatus | null;
  cz_companies: CompanySyncStatus | null;
  backup_healthy: boolean;
  pgbackrest_enabled: boolean;
  pgbackrest_settings: PgBackRestSettings | null;
  backup_output: string;
  dump_directory: string;
  dump_directory_exists: boolean;
  dump_directory_readable: boolean;
  dump_directory_writable: boolean;
  dump_directory_permissions: string;
  dump_directory_owner: string;
  postgres_data_directory: string;
  database_user: string;
  database_owner: string;
  database_user_owns_database: boolean;
  database_user_can_connect: boolean;
  database_user_can_create_database: boolean;
  database_default_tablespace: string;
};
type ServerTab = "health" | "search-index" | "databases" | "sqlx" | "pgbackrest" | "dumps";

enum SearchIndexOperation {
  Upsert = 1,
  Delete = 2,
}

function searchIndexOperationLabel(operation: SearchIndexOperation): string {
  switch (operation) {
    case SearchIndexOperation.Upsert: return "upsert";
    case SearchIndexOperation.Delete: return "delete";
  }
}

type SearchIndexError = {
  job_id: string;
  profile_name: string;
  table_name: string;
  row_id: string;
  operation: SearchIndexOperation;
  attempts: number;
  last_error: string;
};

enum BackupOperationKind {
  Backup = 1,
  Check = 2,
  Dump = 3,
  Setup = 4,
}

type Operation = {
  operation_id: string;
  kind: BackupOperationKind;
  status: number;
  message: string;
  output: string;
  artifact_path: string;
  artifact_sha256: string;
};

type DatabaseInfo = {
  database_name: string;
  active: boolean;
  connectable: boolean;
  size_bytes: number;
  applied_migrations: number;
  pending_migrations: number;
  migration_dirty: boolean;
  application_database: boolean;
  status: string;
  empty: boolean;
};

type DumpInfo = {
  file_name: string;
  size_bytes: number;
  modified_at: string | null;
  readable: boolean;
  permissions: string;
  owner: string;
};

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  const power = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** power).toFixed(power === 0 ? 0 : 1)} ${units[power]}`;
}

function HealthBadge({ healthy }: { healthy: boolean | undefined }) {
  if (healthy === undefined) return <Badge variant="secondary">{tr("msg-loading")}</Badge>;
  return <Badge variant={healthy ? "default" : "destructive"}>{healthy ? tr("server-healthy") : tr("server-unhealthy")}</Badge>;
}

function companyProgress(feed: CompanyFeedStatus): string {
  const progress = feed.progress;
  return progress ? tr(`server-companies-progress-${progress.step}`, { done: progress.done, total: progress.total }) : "";
}

/** The badge says whether to act; the sentence says why and what to do. */
function CompanySyncVerdict({ status }: { status: CompanySyncStatus }) {
  const act = ["stuck", "failed", "outdated", "unreadable", "unavailable"].includes(status.state);
  const variant = status.state === "ok" ? "default" : act ? "destructive" : "secondary";
  const rpo = status.feeds.find((feed) => feed.feed === "rpo");
  const latest = rpo ?? status.feeds.find((feed) => feed.feed === "cz_changes" && feed.data_date) ?? status.feeds.find((feed) => feed.feed === "cz_file");
  const running = status.feeds.find((feed) => feed.progress);
  const activity = status.last_activity_at ? formatLocalDateTime(status.last_activity_at) : "—";
  return (
    <>
      <Badge variant={variant}>{tr(`server-companies-verdict-${status.state}`)}</Badge>
      {running && <div className="mt-1 text-xs">{companyProgress(running)}</div>}
      <div className="mt-1 text-xs text-muted-foreground">
        {tr(`server-companies-advice-${status.state}`, {
          activity,
          date: latest?.data_date ? formatTemporal(latest.data_date) : "—",
          count: rpo?.unreadable ?? 0,
        })}
      </div>
      {(status.state === "failed" || status.state === "unavailable") && status.error && (
        <div className="mt-1 break-words text-xs text-destructive-text">{status.error}</div>
      )}
    </>
  );
}

function AccessBadge({ allowed }: { allowed: boolean | undefined }) {
  if (allowed === undefined) return <Badge variant="secondary">—</Badge>;
  return <Badge variant={allowed ? "default" : "destructive"}>{allowed ? tr("server-yes") : tr("server-no")}</Badge>;
}

function ReadyBadge({ ready }: { ready: boolean | undefined }) {
  if (ready === undefined) return <Badge variant="secondary">{tr("msg-loading")}</Badge>;
  return <Badge variant={ready ? "default" : "destructive"}>{ready ? tr("server-ready") : tr("server-needs-attention")}</Badge>;
}

function OperationCard({ operation }: { operation: Operation }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("server-latest-operation")}</CardTitle>
        <CardDescription>{translateSystemMessage(operation.message)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Badge variant={operation.status === 3 ? "destructive" : operation.status === 2 ? "default" : "secondary"}>
          {operation.status === 1 ? tr("server-running") : operation.status === 2 ? tr("server-succeeded") : tr("server-failed")}
        </Badge>
        {operation.artifact_path && (
          <div className="text-sm">
            <div className="font-medium">{tr("server-artifact-path")}</div>
            <code className="break-all text-xs">{operation.artifact_path}</code>
          </div>
        )}
        {operation.artifact_sha256 && (
          <div className="text-sm">
            <div className="font-medium">SHA-256</div>
            <code className="break-all text-xs">{operation.artifact_sha256}</code>
          </div>
        )}
        {operation.output && (
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs max-md:[overflow-wrap:anywhere]">
            {translateSystemMessage(operation.output)}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}

export default function ServerPage({ directory }: { directory: CompanyUpdates["directory"] }) {
  const auth = useAuth();
  const confirm = useConfirm();
  const [tab, setTab] = useState<ServerTab>("health");
  const canManageServer = canManageBackup(auth.permissions);
  const canRebuildTables = canManage(auth.permissions, STRUCT_TABLE);
  const canRebuildProfiles = canManage(auth.permissions, STRUCT_PROFILE);
  const [health, setHealth] = useState<Health | null>(null);
  const [backupSettings, setBackupSettings] = useState<PgBackRestSettings | null>(null);
  const pgbackrestSettings = backupSettings ?? health?.pgbackrest_settings;
  const [operation, setOperation] = useState<Operation | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [databases, setDatabases] = useState<DatabaseInfo[]>([]);
  const [databaseMode, setDatabaseMode] = useState("");
  const [newDatabase, setNewDatabase] = useState("");
  const [databaseBusy, setDatabaseBusy] = useState("");
  const [databasesLoading, setDatabasesLoading] = useState(false);
  const [serverDumps, setServerDumps] = useState<DumpInfo[]>([]);
  const [serverDumpsLoading, setServerDumpsLoading] = useState(false);
  const [restoreDumpFile, setRestoreDumpFile] = useState("");
  const [restoreDatabase, setRestoreDatabase] = useState("");
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState("");
  const [companyDetailsOpen, setCompanyDetailsOpen] = useState(false);
  const [czCompanyDetailsOpen, setCzCompanyDetailsOpen] = useState(false);
  const [searchDetailsOpen, setSearchDetailsOpen] = useState(false);
  const [storageDetailsOpen, setStorageDetailsOpen] = useState(false);
  const pollTimer = useRef<number | null>(null);
  const session = useWorkspaceSession();
  const guardDisable = useActionGuard(session, tab, canManageServer, health?.endpoint, health?.pgbackrest_enabled,
    health?.pgbackrest_settings?.stanza, health?.pgbackrest_settings?.repository_path, busy, restoreBusy);

  async function loadHealth() {
    setLoading(true);
    setError("");
    try {
      setHealth(await diagnosticsApi.getServerHealth());
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setLoading(false);
    }
  }

  async function loadDatabases() {
    setDatabasesLoading(true);
    try {
      const response = await diagnosticsApi.listServerDatabases();
      setDatabaseMode(response.mode ?? "");
      setDatabases(Array.isArray(response.databases) ? response.databases : []);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setDatabasesLoading(false);
    }
  }

  function disablePgBackRest() {
    const settings = health?.pgbackrest_settings;
    if (!health?.pgbackrest_enabled || !settings || !canManageServer || busy || loading || restoreBusy) return;
    return guardDisable(async isCurrent => {
      if (!await confirmDisablePgBackRest(health.endpoint, settings.stanza, confirm, isCurrent) || !session?.isCurrent()) return;
      setBusy(true);
      setError("");
      try {
        await diagnosticsApi.disablePgBackRest();
        if (!session.isCurrent()) return;
        setBackupSettings(null);
        await loadHealth();
      } catch (cause) {
        if (session.isCurrent()) setError(translateError(cause));
      } finally {
        setBusy(false);
      }
    });
  }

  async function loadServerDumps() {
    setServerDumpsLoading(true);
    try {
      const response = await diagnosticsApi.listServerDatabaseDumps();
      setServerDumps(Array.isArray(response) ? response : []);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setServerDumpsLoading(false);
    }
  }

  const guardCreateDatabase = useGuardedAction(auth.serverId, auth.userId, tab, canManageServer, newDatabase, databaseBusy, restoreBusy);
  async function createDatabase() {
    if (!canManageServer || databaseBusy || restoreBusy) return;
    const name = newDatabase;
    const review = databaseCreationReview(tr, name);
    if (!review) return;
    await guardCreateDatabase(review, async () => {
      setDatabaseBusy(name);
      setError("");
      try {
        await diagnosticsApi.createServerDatabase(name);
        setNewDatabase("");
        await loadDatabases();
      } catch (cause) {
        setError(translateError(cause));
      } finally {
        setDatabaseBusy("");
      }
    });
  }

  function canMigrateDatabase(database: DatabaseInfo) {
    return isManagedDatabaseName(database.database_name)
      && !database.active
      && database.connectable
      && !database.migration_dirty
      && database.pending_migrations !== 0
      && !databaseBusy
      && !restoreBusy;
  }

  async function migrateDatabase(database: DatabaseInfo) {
    if (!await confirm({
      title: tr("users-confirm"),
      description: tr("server-confirm-migrate", { database: database.database_name }),
    })) return;
    setDatabaseBusy(database.database_name);
    setError("");
    try {
      await diagnosticsApi.runServerDatabaseMigrations(database.database_name);
      await loadDatabases();
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setDatabaseBusy("");
    }
  }

  async function restoreDump() {
    if (!restoreDumpFile || !restoreDatabase) return;
    if (!await confirm({
      title: tr("users-confirm"),
      description: tr("server-confirm-restore", { database: restoreDatabase }),
      destructive: true,
    })) return;
    setRestoreBusy(true);
    setRestoreMessage("");
    setError("");
    try {
      await diagnosticsApi.restoreServerDatabase(restoreDatabase, restoreDumpFile);
      setRestoreMessage(tr("server-restore-succeeded", { database: restoreDatabase }));
      setRestoreDumpFile("");
      setRestoreDatabase("");
      await loadDatabases();
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setRestoreBusy(false);
    }
  }

  async function chooseLocalDump() {
    setError("");
    let selected: string | null;
    try {
      const result = await open({
        multiple: false,
        filters: [{ name: tr("server-dump-file"), extensions: ["dump"] }],
      });
      selected = typeof result === "string" ? result : null;
    } catch (cause) {
      setError(translateError(cause));
      return;
    }
    if (!selected) return;

    setRestoreBusy(true);
    setRestoreMessage("");
    try {
      const copied = await diagnosticsApi.copyLocalDumpToServerDirectory(selected);
      await loadServerDumps();
      setRestoreDumpFile(copied.file_name);
      setRestoreMessage(tr("server-local-dump-copied", { file: copied.file_name }));
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setRestoreBusy(false);
    }
  }

  async function pollOperation(operationId: string, kind: BackupOperationKind, retries = 30) {
    try {
      const next = await diagnosticsApi.getBackupOperation(operationId);
      setOperation(next);
      if (next.status === 1) {
        pollTimer.current = window.setTimeout(() => void pollOperation(operationId, kind), 1000);
      } else {
        setBusy(false);
        if (next.kind === BackupOperationKind.Setup) setBackupSettings(null);
        void loadHealth();
        if (next.kind === BackupOperationKind.Dump) void loadServerDumps();
      }
    } catch (cause) {
      if (kind === BackupOperationKind.Setup && retries > 0) {
        pollTimer.current = window.setTimeout(() => void pollOperation(operationId, kind, retries - 1), 2000);
        return;
      }
      setBusy(false);
      setError(translateError(cause));
    }
  }

  async function start(action: () => Promise<Operation>, confirmation: string) {
    if (!await confirm({
      title: tr("users-confirm"),
      description: confirmation,
    })) return;
    setBusy(true);
    setError("");
    try {
      const next = await action();
      setOperation(next);
      void pollOperation(next.operation_id, next.kind);
    } catch (cause) {
      setBusy(false);
      setError(translateError(cause));
    }
  }

  useEffect(() => {
    void loadHealth();
    return () => { if (pollTimer.current !== null) window.clearTimeout(pollTimer.current); };
  }, []);

  useEffect(() => {
    if (!canManageServer) return;
    void loadDatabases();
    void loadServerDumps();
  }, [canManageServer]);

  const archive = health?.archive_transfers;
  const archivePending = (archive?.pending ?? 0) > 0;
  const refreshArchive = archivePending || archive?.healthy === false;
  const companySyncRunning = [health?.sk_companies, health?.cz_companies].some((status) => ["working", "not_loaded"].includes(status?.state ?? ""));
  useEffect(() => {
    if (!companySyncRunning && !refreshArchive) return;
    const timer = window.setInterval(() => { void loadHealth(); }, 5000);
    return () => window.clearInterval(timer);
  }, [companySyncRunning, refreshArchive]);

  const selectedDump = serverDumps.find((dump) => dump.file_name === restoreDumpFile);
  const dumpStorageReady = !!health && health.dump_directory_exists && health.dump_directory_readable && health.dump_directory_writable;
  const databaseManagementReady = !!health && health.database_user_owns_database && health.database_user_can_connect && health.database_user_can_create_database;

  return (
    <PageLayout>
      <PageHeader
        icon={<ServerCog className="h-6 w-6 text-primary-text" />}
        title={tr("nav-server")}
        hint="server-page-description"
      />

      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}

      <SectionSwitcher
        value={tab}
        onSwitch={setTab}
        label={tr("nav-server")}
        className="space-y-4"
        sections={[
          { value: "health", label: tr("server-category-health"), icon: <HeartPulse /> },
          { value: "search-index", label: tr("server-category-search-index"), icon: <RefreshCw />, hidden: !canRebuildTables && !canRebuildProfiles },
          { value: "databases", label: tr("server-category-databases"), icon: <Database />, hidden: !canManageServer },
          { value: "sqlx", label: tr("server-category-sqlx"), icon: <Workflow />, hidden: !canManageServer },
          { value: "pgbackrest", label: tr("server-category-pgbackrest"), icon: <DatabaseBackup />, hidden: !canManageServer },
          { value: "dumps", label: tr("server-category-dumps"), icon: <FileArchive />, hidden: !canManageServer },
        ]}
      >

        <TabsContent value="health">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <HeartPulse className="h-4 w-4" />
                {tr("server-health")}
              </CardTitle>
              <CardDescription>
                {health ? `${health.endpoint} · ${tr("server-version")} ${health.server_version}` : tr("msg-loading")}
              </CardDescription>
            </CardHeader>
            <CardContent className="layout-cards grid gap-3">
              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">{tr("server-database")}</div>
                <HealthBadge healthy={health?.database_healthy} />
                <div className="mt-1 break-all text-xs text-muted-foreground">
                  {health?.database_name || "—"}
                </div>
              </div>
              {canManageServer && (
                <div className="rounded-md border p-3">
                  <div className="mb-2 text-sm font-medium">{tr("server-archive-transfers")}</div>
                  {archive ? (
                    <>
                      <HealthBadge healthy={archive.healthy && !archive.last_error} />
                      <div className="mt-1 text-xs text-muted-foreground">
                        {tr("server-archive-pending", { count: archive.pending })}
                      </div>
                      <div className="mt-1 break-all text-xs text-muted-foreground">{archive.database_name}</div>
                      {archivePending && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {tr("server-archive-oldest", { seconds: archive.oldest_age_seconds })}
                        </div>
                      )}
                      {archive.last_error && <div className="mt-1 break-words text-xs text-destructive">{translateSystemMessage(archive.last_error)}</div>}
                    </>
                  ) : <HealthBadge healthy={health ? false : undefined} />}
                </div>
              )}
              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">{tr("server-search")}</div>
                <HealthBadge healthy={health?.search_healthy} />
                <div className="mt-1 text-xs text-muted-foreground">
                  {health
                    ? tr(
                      !health.search_enabled
                        ? "server-search-disabled"
                        : !health.search_ready
                          ? "server-search-initializing"
                          : health.search_pending_jobs > 0 ? "server-search-catching-up" : "server-search-caught-up"
                    )
                    : tr("msg-loading")}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {health ? tr("server-search-pending", { count: health.search_pending_jobs }) : tr("msg-loading")}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-auto px-1 py-1"
                  onClick={() => setSearchDetailsOpen((open) => !open)}
                >
                  <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${searchDetailsOpen ? "" : "-rotate-90"}`} />
                  {tr(searchDetailsOpen ? "server-hide-search-details" : "server-show-search-details")}
                </Button>
              </div>
              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">{tr("server-ecb")}</div>
                <HealthBadge healthy={health?.ecb_healthy} />
                <div className="mt-1 text-xs text-muted-foreground">{health?.ecb_status ? translateSystemMessage(health.ecb_status) : "—"}</div>
              </div>
              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">{tr("server-companies")}</div>
                {health?.sk_companies === null
                  ? <Badge variant="secondary">{tr("server-companies-disabled")}</Badge>
                  : health?.sk_companies
                    ? <CompanySyncVerdict status={health.sk_companies} />
                    : <HealthBadge healthy={undefined} />}
                {health?.sk_companies && (
                  <Button type="button" variant="ghost" size="sm" className="mt-1 h-auto px-1 py-1" onClick={() => setCompanyDetailsOpen((open) => !open)}>
                    <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${companyDetailsOpen ? "" : "-rotate-90"}`} />
                    {tr(companyDetailsOpen ? "server-companies-hide-details" : "server-companies-show-details")}
                  </Button>
                )}
              </div>
              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">{tr("server-companies-cz")}</div>
                {health?.cz_companies === null
                  ? <Badge variant="secondary">{tr("server-companies-disabled")}</Badge>
                  : health?.cz_companies
                    ? <CompanySyncVerdict status={health.cz_companies} />
                    : <HealthBadge healthy={undefined} />}
                {health?.cz_companies && (
                  <Button type="button" variant="ghost" size="sm" className="mt-1 h-auto px-1 py-1" onClick={() => setCzCompanyDetailsOpen((open) => !open)}>
                    <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${czCompanyDetailsOpen ? "" : "-rotate-90"}`} />
                    {tr(czCompanyDetailsOpen ? "server-companies-hide-details" : "server-companies-show-details")}
                  </Button>
                )}
              </div>
              {directory && (
                <div className="rounded-md border p-3" aria-live="polite">
                  <div className="mb-2 text-sm font-medium">{tr("modules-company-directory")}</div>
                  {directory.disconnected ? (
                    <Badge variant="secondary">{tr("connection-reconnecting")}</Badge>
                  ) : directory.pending === undefined ? (
                    <Badge variant="secondary">{tr("msg-loading")}</Badge>
                  ) : directory.pending === 0 ? (
                    <>
                      <Badge className="bg-success-surface text-success-surface-foreground">{tr("server-directory-synced")}</Badge>
                      <div className="mt-1 text-xs text-muted-foreground">{tr("registry-empty")}</div>
                    </>
                  ) : (
                    <>
                      <Badge className="bg-warning-surface text-warning-surface-foreground">{tr("server-directory-attention")}</Badge>
                      <div className="mt-1 text-xs text-muted-foreground">{tr("registry-review-count", { count: directory.pending })}</div>
                      <Button asChild variant="outline" size="sm" className="mt-2">
                        <Link to={registryReviewPath}>{tr("registry-review-open")}</Link>
                      </Button>
                    </>
                  )}
                </div>
              )}
              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">{tr("server-pgbackrest")}</div>
                {health && !health.pgbackrest_enabled
                  ? <Badge variant="secondary">{tr("server-pgbackrest-disabled")}</Badge>
                  : <HealthBadge healthy={health?.backup_healthy} />}
              </div>
            </CardContent>
            {companyDetailsOpen && health?.sk_companies && (
              <CardContent className="pt-0">
                <div className="layout-fields grid gap-3 rounded-md border p-3">
                  {health.sk_companies.feeds.map((feed) => (
                    <div key={feed.feed} className="space-y-1 text-xs">
                      <div className="text-sm font-medium">{tr(`server-companies-feed-${feed.feed}`)}</div>
                      {feed.progress && <div>{companyProgress(feed)}</div>}
                      <div>{tr("server-companies-data-date")}: {feed.data_date ? formatTemporal(feed.data_date) : "—"}</div>
                      <div>{tr("server-companies-last-success")}: {feed.succeeded_at ? formatLocalDateTime(feed.succeeded_at) : "—"}</div>
                      <div>{tr("server-companies-last-failure")}: {feed.failed_at ? formatLocalDateTime(feed.failed_at) : "—"}</div>
                      {feed.error && <pre className="whitespace-pre-wrap break-words max-md:[overflow-wrap:anywhere]">{feed.error}</pre>}
                      <div>{tr(feed.feed === "rpo" ? "server-companies-records" : "server-companies-items", { count: feed.records })}</div>
                      <div>{tr(feed.feed === "rpo" ? "server-companies-search" : "server-companies-lookup", { count: feed.lookup_rows })}</div>
                      {feed.feed === "rpo" ? <>
                        <div>{tr("server-companies-removed", { count: feed.removed })}</div>
                        <div>{tr("server-companies-unnamed", { count: feed.unnamed })}</div>
                        <div>{tr("server-companies-unreadable", { count: feed.unreadable })}</div>
                        {feed.unreadable > 0 && <div className="text-muted-foreground">{tr("server-companies-unreadable-help")}</div>}
                        {feed.unreadable_records.map((record) => (
                          <div key={record.rpo_id} className="break-words">
                            {tr("server-companies-unreadable-record", { id: record.rpo_id, date: formatTemporal(record.exported_on), error: record.error })}
                          </div>
                        ))}
                      </> : <>
                        <div>{tr("server-companies-invalid", { count: feed.invalid })}</div>
                        <div>{tr("server-companies-ambiguous", { count: feed.ambiguous })}</div>
                      </>}
                    </div>
                  ))}
                </div>
              </CardContent>
            )}
            {czCompanyDetailsOpen && health?.cz_companies && (
              <CardContent className="pt-0">
                <div className="layout-fields grid gap-3 rounded-md border p-3">
                  {health.cz_companies.feeds.map((feed) => (
                    <div key={feed.feed} className="space-y-1 text-xs">
                      <div className="text-sm font-medium">{tr(`server-companies-feed-${feed.feed}`)}</div>
                      {feed.progress && <div>{companyProgress(feed)}</div>}
                      {feed.feed !== "cz_legal_forms" && <div>{tr(feed.feed === "cz_changes" ? "server-companies-applied-through" : "server-companies-data-date")}: {feed.data_date ? formatTemporal(feed.data_date) : "—"}</div>}
                      {feed.feed === "cz_changes" && <div>{tr("server-companies-last-batch")}: {feed.last_batch ?? "—"}</div>}
                      <div>{tr("server-companies-last-success")}: {feed.succeeded_at ? formatLocalDateTime(feed.succeeded_at) : "—"}</div>
                      <div>{tr("server-companies-last-failure")}: {feed.failed_at ? formatLocalDateTime(feed.failed_at) : "—"}</div>
                      {feed.error && <pre className="whitespace-pre-wrap break-words max-md:[overflow-wrap:anywhere]">{feed.error}</pre>}
                      {feed.feed === "cz_file" && <>
                        <div>{tr("server-companies-records", { count: feed.records })}</div>
                        <div>{tr("server-companies-search", { count: feed.lookup_rows })}</div>
                        <div>{tr("server-companies-removed", { count: feed.removed })}</div>
                      </>}
                      {feed.feed === "cz_legal_forms" && <div>{tr("server-companies-items", { count: feed.records })}</div>}
                    </div>
                  ))}
                </div>
              </CardContent>
            )}
            {searchDetailsOpen && (
              <CardContent className="pt-0">
                <div className="space-y-3 rounded-md border p-3">
                  <div className="layout-fields grid gap-3">
                    <div>
                      <div className={uiText.hint}>{tr("server-search-waiting")}</div>
                      <div className="text-lg font-semibold">{health?.search_pending_jobs ?? "—"}</div>
                    </div>
                    <div>
                      <div className={uiText.hint}>{tr("server-search-retrying")}</div>
                      <div className="text-lg font-semibold">{health?.search_retrying_jobs ?? "—"}</div>
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 text-sm font-medium">{tr("server-search-errors")}</div>
                    {health?.search_errors.length ? (
                      <div className="space-y-2">
                        {health.search_errors.map((searchError) => (
                          <div key={searchError.job_id} className="rounded-md bg-muted p-3 text-xs">
                            <div className="font-medium">
                              {tr(
                                "server-search-error-context",
                                {
                                  profile: searchError.profile_name,
                                  table: searchError.table_name,
                                  row: searchError.row_id,
                                  operation: searchIndexOperationLabel(searchError.operation),
                                  attempts: searchError.attempts
                                }
                              )}
                            </div>
                            <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words max-md:[overflow-wrap:anywhere]">
                              {searchError.last_error}
                            </pre>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className={uiText.hint}>{tr("server-search-no-errors")}</div>
                    )}
                  </div>
                </div>
              </CardContent>
            )}
            <CardContent className="pt-0">
              <RefreshButton loading={loading || busy} onRefresh={loadHealth} />
            </CardContent>
          </Card>
        </TabsContent>

        {(canRebuildTables || canRebuildProfiles) && (
          <TabsContent value="search-index" className="space-y-4">
            <SearchIndexCard canRebuildTables={canRebuildTables} canRebuildProfiles={canRebuildProfiles} />
          </TabsContent>
        )}

        {canManageServer && (
          <TabsContent value="databases" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">{tr("server-create-database")}<Hint id="server-create-database-help" /></CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Input
                  className="w-full sm:max-w-sm"
                  value={newDatabase}
                  onChange={(event) => setNewDatabase(event.target.value.toLowerCase())}
                  placeholder={tr("server-database-name")}
                />
                <Button
                  disabled={!!databaseBusy || restoreBusy || !isManagedDatabaseName(newDatabase)}
                  onClick={() => void createDatabase()}
                >
                  {tr("server-create-database")}
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{tr("server-databases")}</CardTitle>
                <CardDescription>{tr("server-mode", { mode: databaseMode || "—" })}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {databases.map((database) => (
                  <div
                    key={database.database_name}
                    className="flex flex-wrap gap-3 rounded-md border p-3 sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-all font-medium">{database.database_name}</span>
                        {database.active && (
                          <Badge>{tr("server-active")}</Badge>
                        )}
                        {database.application_database && (
                          <Badge variant="secondary">Kompress</Badge>
                        )}
                      </div>
                      <div className={uiText.hint}>
                        {formatBytes(database.size_bytes)}
                        {" · "}
                        {database.status}
                      </div>
                    </div>
                  </div>
                ))}
                {databases.length === 0 && (
                  <Placeholder className="py-6">{tr("msg-loading")}</Placeholder>
                )}
                <RefreshButton loading={databasesLoading || !!databaseBusy} onRefresh={loadDatabases} />
              </CardContent>
            </Card><FeedbackAlert tone="info">{tr("server-no-delete")}</FeedbackAlert>
          </TabsContent>
        )}

        {canManageServer && (
          <TabsContent value="sqlx" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">{tr("server-sqlx-migrations")}<Hint id="server-sqlx-help" /></CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {databases.filter((database) => database.database_name !== "postgres").map((database) => (
                  <div
                    key={database.database_name}
                    className="flex flex-wrap gap-3 rounded-md border p-3 sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium max-md:break-all">{database.database_name}</div>
                      <div className={uiText.hint}>
                        {tr("server-migration-counts", { applied: database.applied_migrations, pending: database.pending_migrations })}
                        {" · "}
                        {database.status}
                      </div>
                    </div>
                    <Button
                      disabled={!canMigrateDatabase(database)}
                      onClick={() => void migrateDatabase(database)}
                    >
                      {databaseBusy === database.database_name ? tr("msg-working") : tr("server-run-migrations")}
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {canManageServer && (
          <TabsContent value="pgbackrest" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">{tr("server-pgbackrest-settings")}<Hint id="server-pgbackrest-settings-description" /></CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <label className="block space-y-2">
                  <span className="text-sm font-medium">{tr("server-pgbackrest-folder")}</span>
                  <Input
                    value={pgbackrestSettings?.repository_path ?? ""}
                    disabled={!pgbackrestSettings || loading || busy || restoreBusy || health?.pgbackrest_enabled}
                    onChange={(event) => pgbackrestSettings && setBackupSettings({ ...pgbackrestSettings, repository_path: event.target.value })}
                  />
                </label>
                <details className="space-y-3">
                  <summary className="cursor-pointer text-sm">{tr("server-pgbackrest-advanced")}</summary>
                  <div className="layout-fields grid gap-3">
                    <label className="block space-y-2">
                      <span className="text-sm font-medium">{tr("server-pgbackrest-stanza")}</span>
                      <Input
                        value={pgbackrestSettings?.stanza ?? ""}
                        disabled={!pgbackrestSettings || loading || busy || restoreBusy || health?.pgbackrest_enabled}
                        onChange={(event) => pgbackrestSettings && setBackupSettings({ ...pgbackrestSettings, stanza: event.target.value })}
                      />
                    </label>
                    <label className="block space-y-2">
                      <span className="text-sm font-medium">{tr("server-pgbackrest-retention")}</span>
                      <Input
                        type="number" min={1} max={999} step={1}
                        value={pgbackrestSettings?.retention_full ?? 2}
                        disabled={!pgbackrestSettings || loading || busy || restoreBusy || health?.pgbackrest_enabled}
                        onChange={(event) => pgbackrestSettings && setBackupSettings({ ...pgbackrestSettings, retention_full: Number(event.target.value) })}
                      />
                    </label>
                  </div>
                </details>
                {health?.pgbackrest_enabled ? (
                  <div className="flex items-center gap-1.5">
                    <Button variant="outline" disabled={loading || busy || restoreBusy} onClick={() => void disablePgBackRest()}>
                      {tr("server-pgbackrest-disable")}
                    </Button>
                    <Hint id="server-pgbackrest-disable-help" />
                  </div>
                ) : (
                  <Button disabled={!pgbackrestSettings || loading || busy || restoreBusy}
                    onClick={() => pgbackrestSettings && void start(() => diagnosticsApi.startPgBackRestSetup(pgbackrestSettings), tr("server-pgbackrest-confirm-setup"))}>
                    {tr("server-pgbackrest-setup")}
                  </Button>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <DatabaseBackup className="h-4 w-4" />
                  {tr("server-pgbackrest-operations")}
                  <Hint id="server-pgbackrest-description" />
                </CardTitle>
                {health && !health.pgbackrest_enabled && (
                  <CardDescription>{tr("server-pgbackrest-disabled-description")}</CardDescription>
                )}
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  disabled={loading || !health?.pgbackrest_enabled || busy || restoreBusy}
                  onClick={() => void start(() => diagnosticsApi.startBackup("full"), tr("server-confirm-full"))}
                >
                  {tr("server-full-backup")}
                </Button>
                <Button
                  disabled={loading || !health?.pgbackrest_enabled || busy || restoreBusy}
                  variant="outline"
                  onClick={() => void start(() => diagnosticsApi.startBackup("diff"), tr("server-confirm-diff"))}
                >
                  {tr("server-diff-backup")}
                </Button>
                <Button
                  disabled={loading || !health?.pgbackrest_enabled || busy || restoreBusy}
                  variant="outline"
                  onClick={() => void start(() => diagnosticsApi.startBackup("incr"), tr("server-confirm-incr"))}
                >
                  {tr("server-incr-backup")}
                </Button>
                <Button
                  disabled={loading || !health?.pgbackrest_enabled || busy || restoreBusy}
                  variant="secondary"
                  onClick={() => void start(diagnosticsApi.startBackupCheck, tr("server-confirm-check"))}
                >
                  {tr("server-check-backup")}
                </Button>
              </CardContent>
            </Card>
            {operation && operation.kind !== BackupOperationKind.Dump && <OperationCard operation={operation} />}
            {health?.pgbackrest_enabled && health.backup_output && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{uiMessage("ui-final-3879165d72a5")}</CardTitle>
                </CardHeader>
                <CardContent>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs max-md:[overflow-wrap:anywhere]">
                    {translateSystemMessage(health.backup_output)}
                  </pre>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        )}

        {canManageServer && (
          <TabsContent value="dumps" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">{tr("server-storage-diagnostics")}<Hint id="server-storage-description" /></CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="layout-fields grid gap-3">
                  <div className="space-y-2 rounded-md border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-sm font-medium">{tr("server-dump-storage-ready")}{health && dumpStorageReady && <Hint id="server-dump-storage-ready-help" />}</div>
                      <ReadyBadge ready={health ? dumpStorageReady : undefined} />
                    </div>
                    <code className="block break-all text-xs">{health?.dump_directory || "—"}</code>
                    {(!health || !dumpStorageReady) && <div className={uiText.hint}>
                      {tr(health ? "server-dump-storage-not-ready-help" : "msg-loading")}
                    </div>}
                  </div>
                  <div className="space-y-2 rounded-md border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-sm font-medium">{tr("server-database-management-ready")}{health && databaseManagementReady && <Hint id="server-database-management-ready-help" />}</div>
                      <ReadyBadge ready={health ? databaseManagementReady : undefined} />
                    </div>
                    <div className="text-xs">
                      <span className="font-medium">{health?.database_name || "—"}</span>
                      {" · "}
                      {health?.database_user || "—"}
                    </div>
                    {(!health || !databaseManagementReady) && <div className={uiText.hint}>
                      {tr(health ? "server-database-management-not-ready-help" : "msg-loading")}
                    </div>}
                  </div>
                </div>
                <Collapsible open={storageDetailsOpen} onOpenChange={setStorageDetailsOpen}>
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="px-2">
                      <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${storageDetailsOpen ? "" : "-rotate-90"}`} />
                      {tr(storageDetailsOpen ? "server-hide-storage-details" : "server-show-storage-details")}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-2">
                    <div className="layout-fields grid gap-3">
                      <div className="space-y-3 rounded-md border p-3">
                        <div>
                          <div className="text-sm font-medium">{tr("server-dump-directory")}</div>
                          <code className="break-all text-xs">{health?.dump_directory || "—"}</code>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <span className="flex items-center gap-1 text-xs">
                            {tr("server-exists")}
                            {" "}
                            <AccessBadge allowed={health?.dump_directory_exists} />
                          </span>
                          <span className="flex items-center gap-1 text-xs">
                            {tr("server-readable")}
                            {" "}
                            <AccessBadge allowed={health?.dump_directory_readable} />
                          </span>
                          <span className="flex items-center gap-1 text-xs">
                            {tr("server-writable")}
                            {" "}
                            <AccessBadge allowed={health?.dump_directory_writable} />
                          </span>
                        </div>
                        <div className={uiText.hint}>
                          {tr("server-permissions")}
                          {": "}
                          {health?.dump_directory_permissions || "—"}
                          {" · "}
                          {tr("server-owner")}
                          {": "}
                          {health?.dump_directory_owner || "—"}
                        </div>
                      </div>
                      <div className="space-y-3 rounded-md border p-3">
                        <div>
                          <div className="flex items-center gap-1.5 text-sm font-medium">{tr("server-postgres-data-directory")}<Hint id={["server-postgres-location-help", !health?.postgres_data_directory && "server-postgres-location-restricted"]} /></div>
                          {health?.postgres_data_directory && (
                            <code className="break-all text-xs">{health.postgres_data_directory}</code>
                          )}
                        </div>
                        <div className="layout-fields grid gap-1 text-xs text-muted-foreground">
                          <span>
                            {tr("server-database-user")}
                            {": "}
                            <strong className="text-foreground">{health?.database_user || "—"}</strong>
                          </span>
                          <span>
                            {tr("server-database-owner")}
                            {": "}
                            <strong className="text-foreground">{health?.database_owner || "—"}</strong>
                          </span>
                          <span>
                            {tr("server-default-tablespace")}
                            {": "}
                            <strong className="text-foreground">
                              {health?.database_default_tablespace || "—"}
                            </strong>
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <span className="flex items-center gap-1 text-xs">
                            {tr("server-owns-active-database")}
                            {" "}
                            <AccessBadge allowed={health?.database_user_owns_database} />
                          </span>
                          <span className="flex items-center gap-1 text-xs">
                            {tr("server-can-connect")}
                            {" "}
                            <AccessBadge allowed={health?.database_user_can_connect} />
                          </span>
                          <span className="flex items-center gap-1 text-xs">
                            {tr("server-can-create-databases")}
                            {" "}
                            <AccessBadge allowed={health?.database_user_can_create_database} />
                          </span>
                        </div>
                      </div>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileArchive className="h-4 w-4" />
                  {tr("server-dump-operations")}
                  <Hint id="server-dump-description" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Button
                  disabled={busy || restoreBusy}
                  onClick={() => void start(diagnosticsApi.startDatabaseDump, tr("server-confirm-dump"))}
                >
                  {tr("server-create-dump")}
                </Button>
              </CardContent>
            </Card>
            {operation && operation.kind === BackupOperationKind.Dump && <OperationCard operation={operation} />}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  {tr("server-restore-dump")}
                  <Hint id="server-restore-description" />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Select
                  value={restoreDatabase}
                  onValueChange={setRestoreDatabase}
                  disabled={restoreBusy || busy}
                >
                  <SelectTrigger className="w-full sm:max-w-sm">
                    <SelectValue placeholder={tr("server-select-empty-database")} />
                  </SelectTrigger>
                  <SelectContent>
                    {databases.filter((database) => database.empty && !database.active && database.connectable).map((database) => (
                      <SelectItem key={database.database_name} value={database.database_name}>
                        {database.database_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={restoreDumpFile}
                  onValueChange={setRestoreDumpFile}
                  disabled={restoreBusy || busy}
                >
                  <SelectTrigger className="w-full sm:max-w-lg">
                    <SelectValue placeholder={tr("server-select-server-dump")} />
                  </SelectTrigger>
                  <SelectContent>
                    {serverDumps.map((dump) => (
                      <SelectItem key={dump.file_name} value={dump.file_name}>
                        {dump.file_name}
                        {" · "}
                        {formatBytes(dump.size_bytes)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {health && (health.local_dump_copy_available
                ? (
                  <Button
                    variant="outline"
                    disabled={restoreBusy || busy}
                    onClick={() => void chooseLocalDump()}
                  >
                    <Upload />
                    {tr("server-copy-local-dump")}
                  </Button>
                )
                : (
                  <div className="flex items-center gap-1.5 rounded-md border bg-muted p-3 text-sm text-muted-foreground">
                    <code className="block break-all text-xs text-foreground">
                      {health.dump_directory || "PG_DUMP_DIR"}
                    </code>
                    <Hint id="server-remote-dump-instructions" />
                  </div>
                ))}
                {selectedDump && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      {tr("server-selected-dump-permissions")}
                      {": "}
                      {selectedDump.permissions || "—"}
                    </span>
                    <span>· {tr("server-owner")}: {selectedDump.owner || "—"}</span>
                    <span className="flex items-center gap-1">
                      {"· "}
                      {tr("server-readable")}
                      {" "}
                      <AccessBadge allowed={selectedDump.readable} />
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <RefreshButton loading={serverDumpsLoading || restoreBusy || busy} onRefresh={loadServerDumps} />
                  <Button
                    disabled={restoreBusy || busy || !restoreDatabase || !restoreDumpFile || !selectedDump?.readable}
                    onClick={() => void restoreDump()}
                  >
                    {restoreBusy ? tr("msg-working") : tr("server-restore-dump")}
                  </Button>
                </div>
                {restoreMessage && (<FeedbackAlert tone="info">{restoreMessage}</FeedbackAlert>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </SectionSwitcher>
    </PageLayout>
  );
}
