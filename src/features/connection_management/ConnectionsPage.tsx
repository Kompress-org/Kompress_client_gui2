import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  const [transfer, setTransfer] = useState<"import" | "export" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [forgetting, setForgetting] = useState<Connection | null>(null);
  const dirty = editorOpen && (name !== (editing?.name ?? "") || endpoint !== (editing?.endpoint ?? ""));
  const disabled = busy || connection.busy;

  async function reload() {
    const [next, active] = await Promise.all([api.list(), api.active()]);
    setRegistry(next);
    connection.setActive(active);
  }
  async function run(work: () => Promise<unknown>) {
    if (inFlight.current || useConnection.getState().busy) return;
    inFlight.current = true;
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (error) { setError(translateError(error)); }
    finally { inFlight.current = false; setBusy(false); }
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

  async function closeEditor() {
    if (!inFlight.current && !useConnection.getState().busy && await confirmUnsavedChanges(dirty)) setEditorOpen(false);
  }
  function detectLocal() {
    void run(async () => {
      const server = await api.detectLocal();
      await reload();
      setNotice(`Found ${server.name}. Choose Open to connect.`);
    });
  }

  const page = <PageLayout>
    <PageHeaderRow>
      {embedded ? <p className="text-sm text-muted-foreground">Choose a server to connect to.</p> : <PageHeader title="Connections" description="Choose a server to connect to." />}
      <div className="flex flex-wrap gap-2">
        {!embedded && <Button variant="outline" disabled={disabled} onClick={async () => { if (await confirmUnsavedChanges(dirty)) nav(authenticated ? "/home" : "/login"); }}>Back</Button>}
        <Button disabled={disabled} onClick={() => void edit(null)}>Add server</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={disabled} aria-label="Connection settings"><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={disabled} onSelect={() => { setDocument(""); setError(""); setNotice(""); setTransfer("import"); }}>Import servers</DropdownMenuItem>
            <DropdownMenuItem disabled={disabled || !registry} onSelect={() => {
              setDocument(""); setTransfer("export");
              void run(async () => setDocument(await api.export()));
            }}>Export servers</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </PageHeaderRow>
    {!editorOpen && !transfer && (error || connection.error) && <ErrorAlert>{error || connection.error}</ErrorAlert>}
    <div className="h-5 min-w-0">
      {notice && <p role="status" className="truncate text-sm text-success-text" title={notice}>{notice}</p>}
    </div>
    {!registry && !error && <p role="status">Loading saved servers…</p>}
    {!registry && error && <Button variant="outline" disabled={disabled} onClick={() => void run(reload)}>Retry</Button>}

    {registry && (registry.connections.length === 0 ? <div className="rounded-lg border border-dashed p-6 text-center">
      <h2 className="font-medium">No saved servers</h2>
      <p className="mt-2 text-sm text-muted-foreground">Add a server by its address, or detect one running on this computer.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button disabled={disabled} onClick={() => void edit(null)}>Add server</Button>
        <Button variant="outline" disabled={disabled} onClick={detectLocal}>Detect local server</Button>
      </div>
    </div> : <ul aria-label="Saved servers" className="divide-y rounded-lg border">
      {registry.connections.map((server) => <li key={server.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-words font-medium">{server.name}</span>
            {connection.active?.id === server.id && <Badge variant="secondary">Current</Badge>}
            <Badge variant="outline" className={registry.startup !== "ask" && registry.default_connection === server.id ? undefined : "invisible"} aria-hidden={registry.startup === "ask" || registry.default_connection !== server.id}>Startup default</Badge>
            {server.managed && <Badge variant="outline">Managed</Badge>}
          </div>
          <p className="break-all text-sm text-muted-foreground">{server.endpoint}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button disabled={disabled} onClick={() => {
            if (authenticated && connection.active?.id === server.id) nav("/home");
            else void run(() => api.select(server.id));
          }}>{authenticated && connection.active?.id === server.id ? "Return to work" : "Open"}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={disabled} aria-label={`Options for ${server.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!server.managed && <DropdownMenuItem disabled={disabled} onSelect={() => void edit(server)}>Edit</DropdownMenuItem>}
              <DropdownMenuItem disabled={disabled} onSelect={() => void run(async () => { await api.test(server.id); setNotice(`${server.name} is reachable and its identity is verified.`); })}>Check server</DropdownMenuItem>
              {!server.managed && <DropdownMenuItem variant="destructive" disabled={disabled || (authenticated && connection.active?.id === server.id)} onSelect={() => { setError(""); setForgetting(server); }}>Remove</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>)}
    </ul>)}

    {registry && <div className="flex flex-wrap items-center justify-between gap-4">
      {registry.connections.length > 0 && <Button variant="outline" disabled={disabled} onClick={detectLocal}>Detect local server</Button>}
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
        <Label htmlFor="connection-startup">Startup</Label>
        <Select disabled={disabled} value={registry.startup === "ask" ? "ask" : registry.default_connection ?? "automatic"} onValueChange={(value) => void run(async () => {
          await api.startup(value === "automatic" || value === "ask" ? null : value, value === "ask" ? "ask" : "default_connection"); await reload();
        })}>
          <SelectTrigger id="connection-startup" className="w-full min-w-0 sm:w-64 [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="automatic">Last used server</SelectItem>
            <SelectItem value="ask">Ask each time</SelectItem>
            {registry.connections.map((server) => <SelectItem key={server.id} value={server.id}>Always open {server.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>}

    <Dialog open={editorOpen} onOpenChange={(open) => { if (!open) void closeEditor(); }}>
      <DialogContent data-dirty={dirty ? "true" : undefined} className="max-h-[85vh] overflow-y-auto" showCloseButton={!disabled}>
        <DialogHeader>
          <DialogTitle>{editing ? "Edit server" : "Add server"}</DialogTitle>
          <DialogDescription>Enter the server address. You can save it for later if it is offline.</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(() => save(true)); }}>
          <div className="space-y-2">
            <Label htmlFor="connection-endpoint">Server address</Label>
            <Input id="connection-endpoint" autoFocus value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://erp.example.com:50051" required autoCapitalize="none" spellCheck={false} disabled={disabled || (authenticated && editing?.id === connection.active?.id)} />
            <p className="text-xs text-muted-foreground">Use HTTPS for remote servers. Local servers can use http://localhost:50051.</p>
            {authenticated && editing?.id === connection.active?.id && <p className="text-xs text-muted-foreground">Sign out before changing this server’s address.</p>}
          </div>
          <div className="space-y-2"><Label htmlFor="connection-name">Name (optional)</Label><Input id="connection-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} disabled={disabled} placeholder="Office" /></div>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => void closeEditor()}>Cancel</Button>
            <Button type="button" variant="outline" disabled={disabled || !endpoint.trim()} onClick={() => void run(() => save(false))}>Save for later</Button>
            <Button type="submit" disabled={disabled || !endpoint.trim()}>{authenticated && editing?.id === connection.active?.id ? "Save changes" : "Save and open"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <Dialog open={transfer !== null} onOpenChange={(open) => { if (!open && !disabled) setTransfer(null); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto" showCloseButton={!disabled}>
        <DialogHeader>
          <DialogTitle>{transfer === "import" ? "Import servers" : "Export servers"}</DialogTitle>
          <DialogDescription>{transfer === "import" ? "Paste exported connection settings to add servers to your list." : "Copy these settings to share your servers. Passwords and saved sign-ins are excluded."}</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Label htmlFor="connection-settings-json">Connection settings JSON</Label>
        <Textarea id="connection-settings-json" className="min-h-48" value={document} onChange={(event) => setDocument(event.target.value)} readOnly={transfer === "export"} disabled={disabled} />
        <DialogFooter>
          <Button variant="outline" disabled={disabled} onClick={() => setTransfer(null)}>{transfer === "import" ? "Cancel" : "Close"}</Button>
          {transfer === "import" && <Button disabled={disabled || !document.trim()} onClick={() => void run(async () => {
            await api.import(document); setDocument(""); await reload(); setTransfer(null); setNotice("Servers imported. Choose Open to connect.");
          })}>Import</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <ConfirmDialog open={forgetting !== null} onOpenChange={(open) => { if (!open) setForgetting(null); }} title={`Remove ${forgetting?.name ?? "server"}?`}
      description="Removes this saved server and its saved sign-in from this device. It does not sign out other devices." confirmLabel="Remove" destructive busy={busy}
      onConfirm={() => { if (forgetting) void run(async () => { await api.remove(forgetting.id); setForgetting(null); await reload(); if (!useConnection.getState().active) connection.setStatus("choose"); }); }}>
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>
  </PageLayout>;
  return authenticated ? page : <PageViewport standalone>{page}</PageViewport>;
}
