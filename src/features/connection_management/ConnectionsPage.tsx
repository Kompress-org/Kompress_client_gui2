import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageHeaderRow, PageLayout, PageViewport } from "@/components/layout/PageLayout";
import { useAuth, useConnection } from "@/stores/app";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { translateError } from "@/i18n";
import { connectionsApi as api, type Connection, type Registry } from "./api";

export default function ConnectionsPage({ embedded = false }: { embedded?: boolean }) {
  const authenticated = useAuth((s) => s.authenticated);
  const connection = useConnection();
  const nav = useNavigate();
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [name, setName] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [document, setDocument] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<{ label: string } | null>(null);
  const inFlight = useRef(false);
  const [forgetting, setForgetting] = useState<Connection | null>(null);
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const dirty = editorOpen && (name !== (editing?.name ?? "") || endpoint !== (editing?.endpoint ?? ""));
  const disabled = !!busy || connection.busy;

  async function reload() {
    const [next, active] = await Promise.all([api.list(), api.active()]);
    setRegistry(next);
    connection.setActive(active);
  }
  async function run(label: string, work: () => Promise<unknown>) {
    if (inFlight.current || useConnection.getState().busy) return;
    inFlight.current = true;
    setBusy({ label }); setError(""); setNotice("");
    try { await work(); } catch (error) { setError(translateError(error)); }
    finally { inFlight.current = false; setBusy(null); }
  }
  useEffect(() => {
    let active = true;
    void api.list().then((value) => { if (active) setRegistry(value); }).catch((error) => { if (active) setError(translateError(error)); });
    return () => { active = false; };
  }, [connection.busy]);
  useEffect(() => registerUnsavedDiscardHandler(() => setEditorOpen(false)), []);

  async function edit(value: Connection | null) {
    if (!await confirmUnsavedChanges(dirty)) return;
    setEditing(value); setDraftId(value?.id ?? crypto.randomUUID()); setName(value?.name ?? "");
    setEndpoint(value?.endpoint ?? "");
    setEditorOpen(true); setError(""); setNotice("");
  }
  async function save(open: boolean) {
    const value: Connection = {
      id: draftId, name: name.trim() || endpoint.trim(), endpoint: endpoint.trim(),
      server_id: editing?.server_id ?? null, last_connected_at: editing?.last_connected_at ?? null,
      remembered_username: editing?.remembered_username ?? null, managed: false,
    };
    await api.save(value);
    setEditing(value); setName(value.name); setEndpoint(value.endpoint); setEditorOpen(false);
    await reload();
    setNotice("Server saved.");
    if (open && !(authenticated && connection.active?.id === value.id)) await api.select(value.id);
  }

  const page = <PageLayout>
    <PageHeaderRow>
      {embedded ? <p className="text-sm text-muted-foreground">Manage saved servers and choose which one opens at startup.</p> : <PageHeader title="Connections" description="Open a saved server, or add its address. Your company is selected after sign-in." />}
      <div className="flex gap-2">
        {!embedded && <Button variant="outline" disabled={disabled} onClick={async () => { if (await confirmUnsavedChanges(dirty)) nav(authenticated ? "/home" : "/login"); }}>Back</Button>}
        <Button disabled={disabled} onClick={() => void edit(null)}>Add server</Button>
      </div>
    </PageHeaderRow>
    {(error || connection.error) && <ErrorAlert>{error || connection.error}</ErrorAlert>}
    {(busy || connection.busy) && <p role="status" className="text-sm text-muted-foreground">{busy?.label || "Checking your server…"}</p>}
    {notice && <p role="status" className="text-sm text-success-text">{notice}</p>}
    {!registry && !error && <p role="status">Loading saved servers…</p>}
    {!registry && error && <Button variant="outline" disabled={disabled} onClick={() => void run("Loading servers…", reload)}>Retry</Button>}

    {editorOpen && <Card data-dirty={dirty ? "true" : undefined}>
      <CardHeader><CardTitle>{editing ? "Edit server" : "Add server"}</CardTitle><CardDescription>Save and open checks the server automatically. Use Save for later if it is currently offline.</CardDescription></CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void run("Saving and checking server…", () => save(true)); }}>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="connection-endpoint">Server address</Label>
            <Input id="connection-endpoint" autoFocus value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://erp.example.com:50051" required autoCapitalize="none" spellCheck={false} disabled={disabled || (authenticated && editing?.id === connection.active?.id)} />
            <p className="text-xs text-muted-foreground">Use HTTPS for remote servers. Local servers can use http://localhost:50051.</p>
            {authenticated && editing?.id === connection.active?.id && <p className="text-xs text-muted-foreground">Sign out before changing this server’s address.</p>}
          </div>
          <div className="space-y-2"><Label htmlFor="connection-name">Name (optional)</Label><Input id="connection-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} disabled={disabled} placeholder="Office" /></div>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <Button type="submit" disabled={disabled || !endpoint.trim()}>{authenticated && editing?.id === connection.active?.id ? "Save changes" : "Save and open"}</Button>
            <Button type="button" variant="outline" disabled={disabled || !endpoint.trim()} onClick={() => void run("Saving server…", () => save(false))}>Save for later</Button>
            <Button type="button" variant="ghost" disabled={disabled} onClick={async () => { if (await confirmUnsavedChanges(dirty)) setEditorOpen(false); }}>Cancel</Button>
          </div>
        </form>
      </CardContent>
    </Card>}

    {registry && registry.connections.length === 0 && !editorOpen && <Card>
      <CardHeader><CardTitle>No saved servers</CardTitle><CardDescription>The app checks the default local address automatically. Start your local server and retry, or add a remote server.</CardDescription></CardHeader>
      <CardContent><Button variant="outline" disabled={disabled} onClick={() => nav("/login")}>Return to connection retry</Button></CardContent>
    </Card>}
    <div className="grid gap-3 lg:grid-cols-2">
      {registry?.connections.map((server) => <Card key={server.id} className="gap-3 py-4">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <span className="break-words">{server.name}</span>
            {connection.active?.id === server.id && <Badge variant="secondary">Current</Badge>}
            {registry.default_connection === server.id && <Badge variant="outline">Startup default</Badge>}
            {server.managed && <Badge variant="outline">Managed</Badge>}
          </CardTitle>
          <CardDescription className="break-all">{server.endpoint}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {server.last_connected_at && <p className="text-xs text-muted-foreground">Last connected: {formatLocalDateTime(server.last_connected_at * 1000)}</p>}
          <div className="flex gap-2">
            <Button disabled={disabled} onClick={() => {
              if (authenticated && connection.active?.id === server.id) nav("/home");
              else void run(`Opening ${server.name}…`, () => api.select(server.id));
            }}>{authenticated && connection.active?.id === server.id ? "Return to work" : "Open"}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={disabled} aria-label={`Options for ${server.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem disabled={disabled} onSelect={() => void run(`Checking ${server.name}…`, async () => { await api.test(server.id); setNotice(`${server.name} is reachable and its identity is verified.`); })}>Check server</DropdownMenuItem>
                <DropdownMenuItem disabled={disabled} onSelect={() => void run("Saving startup preference…", async () => { await api.startup(server.id, "default_connection"); await reload(); })}>Open this server at startup</DropdownMenuItem>
                {!server.managed && <>
                  <DropdownMenuItem disabled={disabled} onSelect={() => void edit(server)}>Edit</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" disabled={disabled || (authenticated && connection.active?.id === server.id)} onSelect={() => { setError(""); setForgetting(server); }}>Remove</DropdownMenuItem>
                </>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardContent>
      </Card>)}
    </div>

    {registry && <div className="max-w-md space-y-2">
      <Label htmlFor="connection-startup">When the app starts</Label>
      <Select disabled={disabled} value={registry.startup === "ask" ? "ask" : registry.default_connection ?? "automatic"} onValueChange={(value) => void run("Saving startup preference…", async () => {
        await api.startup(value === "automatic" || value === "ask" ? null : value, value === "ask" ? "ask" : "default_connection"); await reload();
      })}>
        <SelectTrigger id="connection-startup"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="automatic">Reopen the last used server</SelectItem>
          <SelectItem value="ask">Ask me each time</SelectItem>
          {registry.connections.map((server) => <SelectItem key={server.id} value={server.id}>Always open {server.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>}

    <details className="rounded-lg border p-4">
      <summary className="cursor-pointer text-sm font-medium">Import / export</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-muted-foreground">Share server settings without passwords or saved sign-ins. Imports add servers to your list.</p>
        <Label htmlFor="connection-settings-json">Connection settings JSON</Label>
        <Textarea id="connection-settings-json" className="min-h-32" value={document} onChange={(event) => setDocument(event.target.value)} disabled={disabled} />
        <div className="flex gap-2">
          <Button variant="outline" disabled={disabled || !registry} onClick={() => void run("Exporting…", async () => { setDocument(await api.export()); })}>Export</Button>
          <Button variant="outline" disabled={disabled || !document.trim()} onClick={() => void run("Importing…", async () => { await api.import(document); setDocument(""); await reload(); setNotice("Servers imported. Choose Open to connect."); })}>Import</Button>
        </div>
      </div>
    </details>

    <ConfirmDialog open={forgetting !== null} onOpenChange={(open) => { if (!open) setForgetting(null); }} title={`Remove ${forgetting?.name ?? "server"}?`}
      description="Removes this saved server and its saved sign-in from this device. It does not sign out other devices." confirmLabel="Remove" destructive busy={!!busy}
      onConfirm={() => { if (forgetting) void run("Removing server…", async () => { await api.remove(forgetting.id); setForgetting(null); await reload(); if (!useConnection.getState().active) connection.setStatus("choose"); }); }}>
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>
  </PageLayout>;
  return authenticated ? page : <PageViewport standalone>{page}</PageViewport>;
}
