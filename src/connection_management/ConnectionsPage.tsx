import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Textarea } from "@/shared/ui/textarea";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageHeaderRow, PageLayout, PageViewport } from "@/shared/layout/PageLayout";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { translateError } from "@/i18n";
import { connectionsApi as api, type Connection, type Registry } from "./api";
import { isAndroidPlatform, isSshEndpoint } from "./errors";
import { ConnectionErrorSummary, ServerEditorForm } from "./ServerEditorForm";
import { isStartupDefault, ServerPicker, StatusDot, useServerProbes } from "./ServerPicker";

export default function ConnectionsPage({ embedded = false }: { embedded?: boolean }) {
  useUiLanguage();
  const authenticated = useAuth((s) => s.authenticated);
  if (!embedded && !authenticated) return <StandaloneServerPicker />;
  return <ConnectionSettings embedded={embedded} authenticated={authenticated} />;
}

/** `/connections` before sign-in: the same calm picker the login card uses. */
function StandaloneServerPicker() {
  useUiLanguage();
  const connection = useConnection();
  const nav = useNavigate();
  async function select(server: Connection) {
    await api.selectUnauthenticated(server.id);
    nav("/login", { replace: true, state: { reconnect: true } });
  }
  return <PageViewport standalone>
    <div className="mx-auto w-full min-w-0 max-w-md sm:pt-[8vh]">
      <Card className="w-full min-w-0 py-5 sm:py-6">
        <CardContent className="px-4 sm:px-6">
          <ServerPicker activeId={connection.active?.id ?? null}
            onBack={connection.active ? () => nav("/login") : undefined}
            onSelectServer={select}
            externalError={connection.status === "error" && connection.error ? translateError(connection.error) : undefined} />
        </CardContent>
      </Card>
    </div>
  </PageViewport>;
}

/** Settings → Connection (and `/connections` while signed in). */
function ConnectionSettings({ embedded, authenticated }: { embedded: boolean; authenticated: boolean }) {
  useUiLanguage();
  const connection = useConnection();
  const nav = useNavigate();
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [loading, setLoading] = useState(true);
  const [repairOpen, setRepairOpen] = useState(false);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [editorDirty, setEditorDirty] = useState(false);
  const [document, setDocument] = useState("");
  const [transfer, setTransfer] = useState<"import" | "export" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [forgetting, setForgetting] = useState<Connection | null>(null);
  const { statuses, setStatus, check } = useServerProbes(registry?.connections);
  const dirty = editorOpen && editorDirty;
  const disabled = busy || connection.busy;
  const settingsError = error || connection.error;
  const editingActive = authenticated && editing !== null && editing.id === connection.active?.id;

  async function reload() {
    setLoading(true);
    try {
      const [next, active] = await Promise.all([api.list(), api.active()]);
      setRegistry(next);
      connection.setActive(active);
    } finally { setLoading(false); }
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
    setLoading(true);
    void api.list().then((value) => { if (active) { setRegistry(value); setError(""); } }).catch((error) => { if (active) setError(translateError(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [connection.busy]);
  useEffect(() => registerUnsavedDiscardHandler(() => setEditorOpen(false)), []);

  async function edit(value: Connection | null) {
    if (!await confirmUnsavedChanges(dirty)) return;
    setEditing(value); setEditorKey((key) => key + 1);
    setEditorOpen(true); setError(""); setNotice("");
  }
  async function closeEditor() {
    if (!inFlight.current && !useConnection.getState().busy && await confirmUnsavedChanges(dirty)) setEditorOpen(false);
  }
  async function saved(value: Connection, { online }: { online: boolean }) {
    setStatus(value.id, online ? "online" : "offline");
    setEditorOpen(false); setEditing(value);
    await reload();
    setNotice(online ? uiMessage("connection-verified", { name: value.name }) : uiMessage("ui-message-17b95cdbbfd1"));
  }
  function detectLocal() {
    void run(async () => {
      const server = await api.detectLocal();
      await reload();
      setNotice(uiMessage("connection-found", { name: server.name }));
    });
  }

  const page = <PageLayout>
    <PageHeaderRow>
      {embedded ? <p className="text-sm text-muted-foreground">{uiMessage("ui-message-4ace076cb5be")}</p> : <PageHeader title={uiMessage("settings-tab-connection")} hint="ui-message-4ace076cb5be" />}
      <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:min-h-10 max-sm:[&>button:not([aria-haspopup])]:flex-auto">
        {!embedded && <Button variant="outline" disabled={disabled} onClick={async () => { if (await confirmUnsavedChanges(dirty)) nav(authenticated ? "/home" : "/login"); }}>{uiMessage("common-back")}</Button>}
        <Button disabled={disabled} onClick={() => void edit(null)}>{uiMessage("ui-message-1099b2a9965f")}</Button>
        {!isAndroidPlatform() && <Button variant="outline" disabled={disabled} onClick={detectLocal}>{uiMessage("ui-message-6b43437e6b59")}</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={disabled} aria-label={uiMessage("ui-message-b4ddb3c1ca6c")}><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={disabled} onSelect={() => { setDocument(""); setError(""); setNotice(""); setTransfer("import"); }}>{uiMessage("ui-message-bc756792cf77")}</DropdownMenuItem>
            <DropdownMenuItem disabled={disabled || !registry} onSelect={() => {
              setDocument(""); setTransfer("export");
              void run(async () => setDocument(await api.export()));
            }}>{uiMessage("ui-message-b7049e01a4f0")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={disabled || loading} onSelect={() => { setError(""); setRepairOpen(true); }}>{uiMessage("connection-repair")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </PageHeaderRow>
    {!editorOpen && !transfer && !repairOpen && settingsError && <ConnectionErrorSummary raw={error || translateError(connection.error)} />}
    <div className="h-5 min-w-0">
      {notice && <p role="status" className="truncate text-sm text-success-text" title={notice}>{notice}</p>}
    </div>
    {!registry && loading && !settingsError && <p role="status">{uiMessage("ui-message-c576e81d9285")}</p>}
    {!registry && settingsError && <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={disabled} onClick={() => void run(reload)}>{uiMessage("msg-retry")}</Button>
      {!loading && <Button variant="outline" disabled={disabled} onClick={() => setRepairOpen(true)}>{uiMessage("connection-repair")}</Button>}
    </div>}

    {registry && (registry.connections.length === 0 ? <div className="rounded-lg border border-dashed p-4 text-center sm:p-6">
      <h2 className="flex items-center justify-center gap-1.5 font-medium">{uiMessage("ui-message-b03b0d0fa621")}<Hint id="ui-message-3f80cf52021b" /></h2>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button disabled={disabled} onClick={() => void edit(null)}>{uiMessage("ui-message-1099b2a9965f")}</Button>
      </div>
    </div> : <ul role="list" aria-label={uiMessage("ui-message-4bf08480a33e")} className="space-y-2">
      {registry.connections.map((server) => {
        const current = connection.active?.id === server.id;
        const returnToWork = authenticated && current;
        const isDefault = isStartupDefault(registry, server);
        return <li key={server.id} className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-1.5 flex"><StatusDot status={statuses[server.id]} /></span>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-words font-medium">{server.name}</span>
                {current && <Badge variant="secondary">{uiMessage("accounting-current")}</Badge>}
              </div>
              <p className="break-all font-mono text-xs text-muted-foreground">{server.endpoint}</p>
              {server.remembered_username && <p className="truncate text-xs text-muted-foreground">{uiMessage("conn-last-user", { username: server.remembered_username })}</p>}
            </div>
          </div>
          <div className="flex shrink-0 gap-2 max-sm:[&>button]:min-h-10">
            <Button className="max-sm:flex-1" disabled={disabled} onClick={() => {
              if (returnToWork) nav("/home");
              else void run(() => api.select(server.id));
            }}>{returnToWork ? uiMessage("ui-message-bf0c05e82f13") : uiMessage("gui-open")}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" disabled={disabled} aria-label={uiMessage("connection-options", { name: server.name })}><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!server.managed && <DropdownMenuItem disabled={disabled} onSelect={() => void edit(server)}>{uiMessage("reports-edit-report")}</DropdownMenuItem>}
                <DropdownMenuItem disabled={disabled} onSelect={() => void run(async () => {
                  await api.startup(isDefault ? null : server.id, "default_connection"); await reload();
                })}>{isDefault ? uiMessage("conn-clear-default") : uiMessage("conn-set-default")}</DropdownMenuItem>
                <DropdownMenuItem disabled={disabled} onSelect={() => void run(async () => { await check(server.id); setNotice(uiMessage("connection-verified", { name: server.name })); })}>{uiMessage("ui-message-7ff0135b6394")}</DropdownMenuItem>
                {!server.managed && <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={disabled || returnToWork} onSelect={() => { setError(""); setForgetting(server); }}>{uiMessage("bank-remove")}</DropdownMenuItem>
                </>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </li>;
      })}
    </ul>)}

    {registry && <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
        <Label htmlFor="connection-startup">{uiMessage("ui-message-65d48235a91e")}</Label>
        <Select disabled={disabled} value={registry.startup === "ask" ? "ask" : registry.default_connection ?? "automatic"} onValueChange={(value) => void run(async () => {
          await api.startup(value === "automatic" || value === "ask" ? null : value, value === "ask" ? "ask" : "default_connection"); await reload();
        })}>
          <SelectTrigger id="connection-startup" className="w-full min-w-0 sm:w-64 [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="automatic">{uiMessage("ui-message-77ce77c8ce35")}</SelectItem>
            <SelectItem value="ask">{uiMessage("ui-message-3be0feca7417")}</SelectItem>
            {registry.connections.map((server) => <SelectItem key={server.id} value={server.id}>{uiMessage("connection-always-open", { name: server.name })}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>}

    <Dialog open={editorOpen} onOpenChange={(open) => { if (!open) void closeEditor(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto" showCloseButton={!disabled}>
        <DialogHeader>
          <DialogTitle>{editing ? uiMessage("ui-message-84744e63095c") : uiMessage("ui-message-1099b2a9965f")}</DialogTitle>
          <DialogDescription>{uiMessage("ui-message-c30659620d5f")}</DialogDescription>
        </DialogHeader>
        {editorOpen && <ServerEditorForm key={editorKey} initial={editing} authenticatedActive={editingActive}
          onCancel={() => void closeEditor()} onSaved={saved} onDirtyChange={setEditorDirty} />}
      </DialogContent>
    </Dialog>

    <Dialog open={transfer !== null} onOpenChange={(open) => { if (!open && !disabled) setTransfer(null); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto" showCloseButton={!disabled}>
        <DialogHeader>
          <DialogTitle>{transfer === "import" ? uiMessage("ui-message-bc756792cf77") : uiMessage("ui-message-b7049e01a4f0")}</DialogTitle>
          <DialogDescription>{transfer === "import" ? uiMessage("ui-message-944e69a97307") : uiMessage("ui-message-52892d45fb02")}</DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Label htmlFor="connection-settings-json">{uiMessage("ui-message-1401be3c91ca")}</Label>
        <Textarea id="connection-settings-json" className="min-h-48" value={document} onChange={(event) => setDocument(event.target.value)} readOnly={transfer === "export"} disabled={disabled} />
        <DialogFooter>
          <Button variant="outline" disabled={disabled} onClick={() => setTransfer(null)}>{transfer === "import" ? uiMessage("bank-cancel") : uiMessage("accounting-close")}</Button>
          {transfer === "import" && <Button disabled={disabled || !document.trim()} onClick={() => void run(async () => {
            await api.import(document); setDocument(""); await reload(); setTransfer(null); setNotice(uiMessage("ui-message-1583173aac0c"));
          })}>{uiMessage("reports-nav-import")}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <ConfirmDialog open={repairOpen} onOpenChange={setRepairOpen} title={uiMessage("connection-repair-title")}
      description={uiMessage("connection-repair-description")} confirmLabel={uiMessage("connection-repair")} busy={busy}
      onConfirm={() => void run(async () => {
        await api.repairHistory();
        await reload(); setRepairOpen(false);
        connection.setStatus(authenticated ? "ready" : "choose");
        setNotice(uiMessage("connection-history-repaired"));
      })}>
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>

    <ConfirmDialog open={forgetting !== null} onOpenChange={(open) => { if (!open) setForgetting(null); }} title={uiMessage("connection-remove", { name: forgetting?.name ?? "" })}
      description={uiMessage("ui-message-a340f0bee58a")} confirmLabel={uiMessage("bank-remove")} destructive busy={busy}
      disabled={disabled || !forgetting || !registry?.connections.includes(forgetting)}
      onConfirm={() => { if (forgetting) void run(async () => { await api.remove(forgetting.id); setForgetting(null); await reload(); if (!useConnection.getState().active) connection.setStatus("choose"); }); }}>
      {forgetting && isSshEndpoint(forgetting.endpoint) && <p className="text-sm">{uiMessage("impact-ssh-forget")}</p>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>
  </PageLayout>;
  return authenticated ? page : <PageViewport standalone>{page}</PageViewport>;
}
