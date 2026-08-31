import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DatabaseBackup, HeartPulse, ServerCog } from "lucide-react";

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
    return () => { if (pollTimer.current !== null) window.clearTimeout(pollTimer.current); };
  }, []);

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><ServerCog className="h-6 w-6 text-primary" />{tr("nav-server")}</h1>
        <p className="text-sm text-muted-foreground">{tr("server-page-description")}</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><DatabaseBackup className="h-4 w-4" />{tr("server-backup-operations")}</CardTitle>
          <CardDescription>{tr("server-backup-description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void start(() => api.startBackup("full"), tr("server-confirm-full"))}>{tr("server-full-backup")}</Button>
          <Button disabled={busy} variant="outline" onClick={() => void start(() => api.startBackup("diff"), tr("server-confirm-diff"))}>{tr("server-diff-backup")}</Button>
          <Button disabled={busy} variant="outline" onClick={() => void start(() => api.startBackup("incr"), tr("server-confirm-incr"))}>{tr("server-incr-backup")}</Button>
          <Button disabled={busy} variant="secondary" onClick={() => void start(api.startBackupCheck, tr("server-confirm-check"))}>{tr("server-check-backup")}</Button>
          <Button disabled={busy} variant="secondary" onClick={() => void start(api.startDatabaseDump, tr("server-confirm-dump"))}>{tr("server-create-dump")}</Button>
        </CardContent>
      </Card>

      {operation && <Card>
        <CardHeader><CardTitle className="text-base">{tr("server-latest-operation")}</CardTitle><CardDescription>{operation.message}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Badge variant={operation.status === 3 ? "destructive" : operation.status === 2 ? "default" : "secondary"}>{operation.status === 1 ? tr("server-running") : operation.status === 2 ? tr("server-succeeded") : tr("server-failed")}</Badge>
          {operation.artifact_path && <div className="text-sm"><div className="font-medium">{tr("server-artifact-path")}</div><code className="break-all text-xs">{operation.artifact_path}</code></div>}
          {operation.artifact_sha256 && <div className="text-sm"><div className="font-medium">SHA-256</div><code className="break-all text-xs">{operation.artifact_sha256}</code></div>}
          {operation.output && <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{operation.output}</pre>}
        </CardContent>
      </Card>}

      {health?.backup_output && <Card><CardHeader><CardTitle className="text-base">pgBackRest info</CardTitle></CardHeader><CardContent><pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{health.backup_output}</pre></CardContent></Card>}
    </div>
  );
}
