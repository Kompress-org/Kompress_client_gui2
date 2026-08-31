import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/stores/app";
import { Database, DatabaseBackup, HeartPulse, ServerCog, Workflow } from "lucide-react";

type Health = {
  endpoint: string;
  server_version: string;
  database_name: string;
  database_healthy: boolean;
  search_healthy: boolean;
  ecb_healthy: boolean;
  ecb_status: string;
  backup_healthy: boolean;
  backup_output: string;
};

type Operation = {
  operation_id: string;
  kind: number;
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
};

function isManagedDatabaseName(name: string) {
  return /^[a-z][a-z0-9_]{0,62}$/.test(name)
    && !["postgres", "template0", "template1"].includes(name);
}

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

export default function ServerPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [databases, setDatabases] = useState<DatabaseInfo[]>([]);
  const [databaseMode, setDatabaseMode] = useState("");
  const [newDatabase, setNewDatabase] = useState("");
  const [databaseBusy, setDatabaseBusy] = useState("");
  const pollTimer = useRef<number | null>(null);

  async function loadHealth() {
    setError("");
    try {
      setHealth(await api.getServerHealth());
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setLoading(false);
    }
  }

  async function loadDatabases() {
    try {
      const response = await api.listServerDatabases();
      setDatabaseMode(response.mode ?? "");
      setDatabases(Array.isArray(response.databases) ? response.databases : []);
    } catch (cause) {
      setError(translateError(cause));
    }
  }

  async function createDatabase() {
    const name = newDatabase.trim();
    if (!name) return;
    setDatabaseBusy(name);
    setError("");
    try {
      await api.createServerDatabase(name);
      setNewDatabase("");
      await loadDatabases();
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setDatabaseBusy("");
    }
  }

  async function migrateDatabase(database: DatabaseInfo) {
    if (!window.confirm(tr("server-confirm-migrate", { database: database.database_name }))) return;
    setDatabaseBusy(database.database_name);
    setError("");
    try {
      await api.runServerDatabaseMigrations(database.database_name);
      await loadDatabases();
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setDatabaseBusy("");
    }
  }

  async function activateDatabase(database: DatabaseInfo) {
    if (!window.confirm(tr("server-confirm-activate", { database: database.database_name }))) return;
    setDatabaseBusy(database.database_name);
    setError("");
    try {
      const response = await api.activateServerDatabase(database.database_name);
      if (response.switching) {
        useAuth.getState().clear();
        window.location.hash = "#/login";
      }
    } catch (cause) {
      setError(translateError(cause));
      setDatabaseBusy("");
    }
  }

  async function pollOperation(operationId: string) {
    try {
      const next = await api.getBackupOperation(operationId);
      setOperation(next);
      if (next.status === 1) {
        pollTimer.current = window.setTimeout(() => void pollOperation(operationId), 1000);
      } else {
        setBusy(false);
        void loadHealth();
      }
    } catch (cause) {
      setBusy(false);
      setError(translateError(cause));
    }
  }

  async function start(action: () => Promise<Operation>, confirmation: string) {
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError("");
    try {
      const next = await action();
      setOperation(next);
      void pollOperation(next.operation_id);
    } catch (cause) {
      setBusy(false);
      setError(translateError(cause));
    }
  }

  useEffect(() => {
    void loadHealth();
    void loadDatabases();
    return () => { if (pollTimer.current !== null) window.clearTimeout(pollTimer.current); };
  }, []);

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><ServerCog className="h-6 w-6 text-primary" />{tr("nav-server")}</h1>
        <p className="text-sm text-muted-foreground">{tr("server-page-description")}</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Tabs defaultValue="health" className="space-y-4">
        <TabsList className="h-auto max-w-full flex-wrap">
          <TabsTrigger value="health"><HeartPulse className="mr-1 h-4 w-4" />{tr("server-category-health")}</TabsTrigger>
          <TabsTrigger value="databases"><Database className="mr-1 h-4 w-4" />{tr("server-category-databases")}</TabsTrigger>
          <TabsTrigger value="sqlx"><Workflow className="mr-1 h-4 w-4" />{tr("server-category-sqlx")}</TabsTrigger>
          <TabsTrigger value="backups"><DatabaseBackup className="mr-1 h-4 w-4" />{tr("server-category-backups")}</TabsTrigger>
        </TabsList>

        <TabsContent value="health">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base"><HeartPulse className="h-4 w-4" />{tr("server-health")}</CardTitle>
              <CardDescription>{health ? `${health.endpoint} · ${tr("server-version")} ${health.server_version}` : tr("msg-loading")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border p-3"><div className="mb-2 text-sm font-medium">{tr("server-database")}</div><HealthBadge healthy={health?.database_healthy} /><div className="mt-1 break-all text-xs text-muted-foreground">{health?.database_name || "—"}</div></div>
              <div className="rounded-md border p-3"><div className="mb-2 text-sm font-medium">{tr("server-search")}</div><HealthBadge healthy={health?.search_healthy} /></div>
              <div className="rounded-md border p-3"><div className="mb-2 text-sm font-medium">{tr("server-ecb")}</div><HealthBadge healthy={health?.ecb_healthy} /><div className="mt-1 text-xs text-muted-foreground">{health?.ecb_status || "—"}</div></div>
              <div className="rounded-md border p-3"><div className="mb-2 text-sm font-medium">{tr("server-backups")}</div><HealthBadge healthy={health?.backup_healthy} /></div>
            </CardContent>
            <CardContent className="pt-0"><Button variant="outline" size="sm" disabled={loading || busy} onClick={() => void loadHealth()}>{tr("gui-refresh")}</Button></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="databases" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">{tr("server-create-database")}</CardTitle><CardDescription>{tr("server-create-database-help")}</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Input className="w-full sm:max-w-sm" value={newDatabase} onChange={(event) => setNewDatabase(event.target.value.toLowerCase())} placeholder={tr("server-database-name")} />
              <Button disabled={!!databaseBusy || !isManagedDatabaseName(newDatabase)} onClick={() => void createDatabase()}>{tr("server-create-database")}</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">{tr("server-databases")}</CardTitle><CardDescription>{tr("server-mode", { mode: databaseMode || "—" })} · {tr("server-selection-persistence")}</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {databases.map((database) => <div key={database.database_name} className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="break-all font-medium">{database.database_name}</span>{database.active && <Badge>{tr("server-active")}</Badge>}{database.application_database && <Badge variant="secondary">Komp</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{formatBytes(database.size_bytes)} · {database.status}</div>
                </div>
                <Button variant="outline" disabled={!isManagedDatabaseName(database.database_name) || database.active || !database.connectable || !database.application_database || database.pending_migrations !== 0 || database.migration_dirty || !!databaseBusy} onClick={() => void activateDatabase(database)}>{tr("server-activate")}</Button>
              </div>)}
              {databases.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">{tr("msg-loading")}</div>}
              <Button variant="outline" size="sm" disabled={!!databaseBusy} onClick={() => void loadDatabases()}>{tr("gui-refresh")}</Button>
            </CardContent>
          </Card>
          <Alert><AlertDescription>{tr("server-no-delete")}</AlertDescription></Alert>
        </TabsContent>

        <TabsContent value="sqlx" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">{tr("server-sqlx-migrations")}</CardTitle><CardDescription>{tr("server-sqlx-help")}</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {databases.filter((database) => database.database_name !== "postgres").map((database) => <div key={database.database_name} className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1"><div className="font-medium">{database.database_name}</div><div className="text-xs text-muted-foreground">{tr("server-migration-counts", { applied: database.applied_migrations, pending: database.pending_migrations })} · {database.status}</div></div>
                <Button disabled={!isManagedDatabaseName(database.database_name) || database.active || !database.connectable || database.migration_dirty || database.pending_migrations === 0 || !!databaseBusy} onClick={() => void migrateDatabase(database)}>{databaseBusy === database.database_name ? tr("msg-working") : tr("server-run-migrations")}</Button>
              </div>)}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="backups" className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><DatabaseBackup className="h-4 w-4" />{tr("server-backup-operations")}</CardTitle><CardDescription>{tr("server-backup-description")}</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void start(() => api.startBackup("full"), tr("server-confirm-full"))}>{tr("server-full-backup")}</Button>
              <Button disabled={busy} variant="outline" onClick={() => void start(() => api.startBackup("diff"), tr("server-confirm-diff"))}>{tr("server-diff-backup")}</Button>
              <Button disabled={busy} variant="outline" onClick={() => void start(() => api.startBackup("incr"), tr("server-confirm-incr"))}>{tr("server-incr-backup")}</Button>
              <Button disabled={busy} variant="secondary" onClick={() => void start(api.startBackupCheck, tr("server-confirm-check"))}>{tr("server-check-backup")}</Button>
              <Button disabled={busy} variant="secondary" onClick={() => void start(api.startDatabaseDump, tr("server-confirm-dump"))}>{tr("server-create-dump")}</Button>
            </CardContent>
          </Card>
          {operation && <Card><CardHeader><CardTitle className="text-base">{tr("server-latest-operation")}</CardTitle><CardDescription>{operation.message}</CardDescription></CardHeader><CardContent className="space-y-3"><Badge variant={operation.status === 3 ? "destructive" : operation.status === 2 ? "default" : "secondary"}>{operation.status === 1 ? tr("server-running") : operation.status === 2 ? tr("server-succeeded") : tr("server-failed")}</Badge>{operation.artifact_path && <div className="text-sm"><div className="font-medium">{tr("server-artifact-path")}</div><code className="break-all text-xs">{operation.artifact_path}</code></div>}{operation.artifact_sha256 && <div className="text-sm"><div className="font-medium">SHA-256</div><code className="break-all text-xs">{operation.artifact_sha256}</code></div>}{operation.output && <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{operation.output}</pre>}</CardContent></Card>}
          {health?.backup_output && <Card><CardHeader><CardTitle className="text-base">pgBackRest info</CardTitle></CardHeader><CardContent><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{health.backup_output}</pre></CardContent></Card>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
