import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, MoreHorizontal, Plus, Star } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { cn } from "@/shared/utils/utils";
import { translateError } from "@/i18n";
import { connectionsApi as api, type Connection, type Registry } from "./api";
import { isAndroidPlatform, isSshEndpoint } from "./errors";
import { ConnectionErrorSummary, ServerEditorForm } from "./ServerEditorForm";

export type ServerStatus = "checking" | "online" | "offline";

const PROBE_CONCURRENCY = 3;

/**
 * Quietly checks which saved servers answer. Servers already probed keep their
 * status across list reloads; `check` re-probes one on demand. Results that
 * arrive after unmount or after a newer probe are dropped.
 */
export function useServerProbes(servers: Connection[] | undefined) {
  const [statuses, setStatuses] = useState<Record<string, ServerStatus>>({});
  const known = useRef(new Set<string>());
  const alive = useRef(true);
  const ids = servers?.map((server) => server.id).join("\n") ?? "";

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    const pending = (ids ? ids.split("\n") : []).filter((id) => !known.current.has(id));
    if (pending.length === 0) return;
    let cancelled = false;
    for (const id of pending) known.current.add(id);
    setStatuses((current) => ({ ...current, ...Object.fromEntries(pending.map((id) => [id, "checking" as const])) }));
    const queue = [...pending];
    const unfinished = new Set(pending);
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const probed = id;
        let status: ServerStatus;
        try { await api.probe(probed); status = "online"; } catch { status = "offline"; }
        if (cancelled || !alive.current) return;
        unfinished.delete(probed);
        setStatuses((current) => ({ ...current, [probed]: status }));
      }
    };
    for (let index = 0; index < Math.min(PROBE_CONCURRENCY, queue.length); index += 1) void worker();
    return () => {
      cancelled = true;
      // Unfinished probes are retried by the next run of this effect.
      for (const id of unfinished) known.current.delete(id);
      if (alive.current) setStatuses((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !unfinished.has(id))));
    };
  }, [ids]);

  const setStatus = useCallback((id: string, status: ServerStatus) => {
    known.current.add(id);
    if (alive.current) setStatuses((current) => ({ ...current, [id]: status }));
  }, []);

  const check = useCallback(async (id: string) => {
    setStatus(id, "checking");
    try { await api.test(id); setStatus(id, "online"); }
    catch (error) { setStatus(id, "offline"); throw error; }
  }, [setStatus]);

  return { statuses, setStatus, check };
}

export function StatusDot({ status }: { status?: ServerStatus }) {
  useUiLanguage();
  const label = status === "online" ? uiMessage("conn-status-online")
    : status === "offline" ? uiMessage("conn-status-offline")
    : uiMessage("conn-status-checking");
  return <span role="img" title={label} aria-label={label} className={cn(
    "inline-block size-2.5 shrink-0 rounded-full",
    status === "online" && "bg-success",
    status === "offline" && "bg-destructive",
    (!status || status === "checking") && "animate-pulse bg-muted-foreground/40",
  )} />;
}

export function isStartupDefault(registry: Registry, server: Connection) {
  return registry.startup !== "ask" && registry.default_connection === server.id;
}

export type ServerPickerProps = {
  activeId?: string | null;
  initialEditing?: Connection | null;
  onBack?: () => void;
  onSelectServer: (connection: Connection) => void | Promise<void>;
  externalError?: string;
  /** Told when adding or editing a server starts or ends, so the host can give the editor more room. */
  onEditingChange?: (editing: boolean) => void;
};

type View = { kind: "list" } | { kind: "edit"; server: Connection | null };

export function ServerPicker({ activeId = null, initialEditing = null, onBack, onSelectServer, externalError, onEditingChange }: ServerPickerProps) {
  useUiLanguage();
  const connection = useConnection();
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [view, setView] = useState<View>(initialEditing ? { kind: "edit", server: initialEditing } : { kind: "list" });
  const [editorDirty, setEditorDirty] = useState(false);
  const [forgetting, setForgetting] = useState<Connection | null>(null);
  const [repairOpen, setRepairOpen] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const { statuses, setStatus, check } = useServerProbes(registry?.connections);
  const disabled = busy || connection.busy;
  const shownError = error || externalError || "";

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function reload() {
    setLoading(true);
    try {
      const [next, active] = await Promise.all([api.list(), api.active()]);
      if (!mounted.current) return;
      setRegistry(next); setLoadError("");
      connection.setActive(active);
    } catch (err) {
      if (mounted.current) setLoadError(translateError(err));
      throw err;
    } finally { if (mounted.current) setLoading(false); }
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    void api.list()
      .then((value) => { if (active) { setRegistry(value); setLoadError(""); } })
      .catch((err) => { if (active) setLoadError(translateError(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [connection.busy]);

  async function run(work: () => Promise<unknown>) {
    if (inFlight.current || useConnection.getState().busy) return;
    inFlight.current = true;
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { if (mounted.current) setError(translateError(err)); }
    finally {
      inFlight.current = false;
      if (mounted.current) { setBusy(false); setChoosing(null); }
    }
  }

  function choose(server: Connection) {
    void run(async () => { setChoosing(server.id); await onSelectServer(server); });
  }

  function showView(next: View) {
    setView(next);
    // Same update as the view change, so the editor's first layout already has the host's room.
    onEditingChange?.(next.kind === "edit");
  }

  function openEditor(server: Connection | null) {
    setError(""); setNotice("");
    showView({ kind: "edit", server });
  }

  async function leaveEditor() {
    if (!await confirmUnsavedChanges(editorDirty)) return;
    showView({ kind: "list" });
    void reload().catch(() => undefined);
  }

  async function handleSaved(saved: Connection, { online }: { online: boolean }) {
    setStatus(saved.id, online ? "online" : "offline");
    if (online) { await onSelectServer(saved); return; }
    showView({ kind: "list" });
    await reload();
    if (mounted.current) setNotice(uiMessage("ui-message-17b95cdbbfd1"));
  }

  async function back() {
    if (onBack && await confirmUnsavedChanges(editorDirty)) onBack();
  }

  function detectLocal() {
    void run(async () => { const server = await api.detectLocal(); await onSelectServer(server); });
  }

  const statusLine = <div className="min-h-5 min-w-0">
    {notice && <p role="status" className="truncate text-sm text-success-text" title={notice}>{notice}</p>}
  </div>;

  const dialogs = <>
    <ConfirmDialog open={repairOpen} onOpenChange={setRepairOpen} title={uiMessage("connection-repair-title")}
      description={uiMessage("connection-repair-description")} confirmLabel={uiMessage("connection-repair")} busy={busy}
      onConfirm={() => void run(async () => {
        await api.repairHistory();
        await reload(); setRepairOpen(false);
        connection.setStatus(useAuth.getState().authenticated ? "ready" : "choose");
        setNotice(uiMessage("connection-history-repaired"));
      })}>
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>
    <ConfirmDialog open={forgetting !== null} onOpenChange={(open) => { if (!open) setForgetting(null); }} title={uiMessage("connection-remove", { name: forgetting?.name ?? "" })}
      description={uiMessage("ui-message-a340f0bee58a")} confirmLabel={uiMessage("bank-remove")} destructive busy={busy}
      disabled={disabled || !forgetting || !registry?.connections.includes(forgetting)}
      onConfirm={() => { if (forgetting) void run(async () => {
        await api.remove(forgetting.id); setForgetting(null); await reload();
        if (!useConnection.getState().active) connection.setStatus("choose");
      }); }}>
      {forgetting && isSshEndpoint(forgetting.endpoint) && <p className="text-sm">{uiMessage("impact-ssh-forget")}</p>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>
  </>;

  // a) Add / Edit
  if (view.kind === "edit") return <div className="space-y-4">
    <div className="flex items-center gap-2">
      <Button type="button" variant="ghost" className="-ml-2" onClick={() => void leaveEditor()}>
        <ArrowLeft aria-hidden />{uiMessage("common-back")}
      </Button>
      <h2 className="min-w-0 flex-1 truncate text-right text-base font-semibold">
        {view.server ? uiMessage("ui-message-84744e63095c") : uiMessage("ui-message-1099b2a9965f")}
      </h2>
    </div>
    <ServerEditorForm key={view.server?.id ?? "new"} initial={view.server} onSaved={handleSaved} onDirtyChange={setEditorDirty} />
  </div>;

  // Registry could not be read (e.g. corrupt history): keep recovery reachable.
  if (!registry) return <div className="space-y-4">
    <div className="flex items-center gap-2">
      {onBack && <Button type="button" variant="ghost" size="icon" className="-ml-2" aria-label={uiMessage("common-back")} onClick={() => void back()}><ArrowLeft /></Button>}
      <h2 className="min-w-0 flex-1 text-lg font-semibold">{uiMessage("ui-message-89d099e88aef")}</h2>
    </div>
    {loading && !loadError && <p role="status" className="text-sm text-muted-foreground">{uiMessage("ui-message-c576e81d9285")}</p>}
    {loadError && <>
      <ConnectionErrorSummary raw={loadError} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={disabled} onClick={() => void run(reload)}>{uiMessage("msg-retry")}</Button>
        {!loading && <Button variant="outline" disabled={disabled} onClick={() => setRepairOpen(true)}>{uiMessage("connection-repair")}</Button>}
      </div>
    </>}
    {statusLine}
    {dialogs}
  </div>;

  // b) First run: no saved servers yet
  if (registry.connections.length === 0) return <div className="space-y-5">
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {onBack && <Button type="button" variant="ghost" size="icon" className="-ml-2" aria-label={uiMessage("common-back")} onClick={() => void back()}><ArrowLeft /></Button>}
        <h2 className="min-w-0 flex-1 text-xl font-semibold leading-tight">{uiMessage("conn-connect-heading")}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{uiMessage("conn-connect-subtitle")}</p>
    </div>
    {shownError && <ConnectionErrorSummary raw={shownError} />}
    <ServerEditorForm submitLabel={uiMessage("conn-connect-action")} onSaved={handleSaved} onDirtyChange={setEditorDirty} />
    {!isAndroidPlatform() && <div className="border-t pt-4">
      <Button type="button" variant="ghost" className="w-full text-muted-foreground" disabled={disabled} onClick={detectLocal}>
        <span className="relative inline-flex items-center">
          {busy && <Loader2 className="absolute -start-5 animate-spin" aria-hidden />}
          {uiMessage("ui-message-6b43437e6b59")}
        </span>
      </Button>
    </div>}
    {statusLine}
    {dialogs}
  </div>;

  // c) Saved servers
  return <div className="space-y-4">
    <div className="flex items-center gap-2">
      {onBack && <Button type="button" variant="ghost" size="icon" className="-ml-2" aria-label={uiMessage("common-back")} disabled={disabled} onClick={() => void back()}><ArrowLeft /></Button>}
      <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{uiMessage("ui-message-89d099e88aef")}</h2>
    </div>

    {shownError && <ConnectionErrorSummary raw={shownError} />}

    <ul role="list" aria-label={uiMessage("ui-message-4bf08480a33e")} className="space-y-2">
      {registry.connections.map((server) => {
        const isDefault = isStartupDefault(registry, server);
        return <li key={server.id} className={cn(
          "flex min-w-0 items-stretch rounded-lg border bg-card transition-colors hover:bg-accent/50 focus-within:border-ring",
          activeId === server.id && "border-primary/40",
        )}>
          <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-l-lg px-3 py-2.5 text-left outline-none disabled:cursor-not-allowed disabled:opacity-60"
            disabled={disabled} onClick={() => choose(server)}>
            <span className="relative flex shrink-0 items-center justify-center">
              <StatusDot status={statuses[server.id]} />
              {choosing === server.id && <Loader2 className="absolute size-5 animate-spin text-muted-foreground" aria-hidden />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium">{server.name}</span>
                {isDefault && <Star className="size-3.5 shrink-0 fill-current text-muted-foreground" role="img" aria-label={uiMessage("ui-message-9ea01526bad5")} />}
              </span>
              <span className="block truncate font-mono text-xs text-muted-foreground" title={server.endpoint}>{server.endpoint}</span>
              {server.remembered_username && <span className="block truncate text-xs text-muted-foreground">{uiMessage("conn-last-user", { username: server.remembered_username })}</span>}
            </span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="m-1 self-center text-muted-foreground" disabled={disabled} aria-label={uiMessage("connection-options", { name: server.name })}><MoreHorizontal /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!server.managed && <DropdownMenuItem disabled={disabled} onSelect={() => openEditor(server)}>{uiMessage("reports-edit-report")}</DropdownMenuItem>}
              <DropdownMenuItem disabled={disabled} onSelect={() => void run(async () => {
                await api.startup(isDefault ? null : server.id, "default_connection"); await reload();
              })}>{isDefault ? uiMessage("conn-clear-default") : uiMessage("conn-set-default")}</DropdownMenuItem>
              <DropdownMenuItem disabled={disabled} onSelect={() => void run(async () => {
                await check(server.id); setNotice(uiMessage("connection-verified", { name: server.name }));
              })}>{uiMessage("ui-message-7ff0135b6394")}</DropdownMenuItem>
              {!server.managed && <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" disabled={disabled} onSelect={() => { setError(""); setForgetting(server); }}>{uiMessage("bank-remove")}</DropdownMenuItem>
              </>}
            </DropdownMenuContent>
          </DropdownMenu>
        </li>;
      })}
    </ul>
    <Button type="button" variant="outline" className="w-full" disabled={disabled} onClick={() => openEditor(null)}>
      <Plus aria-hidden />{uiMessage("ui-message-1099b2a9965f")}
    </Button>
    {statusLine}
    {dialogs}
  </div>;
}
