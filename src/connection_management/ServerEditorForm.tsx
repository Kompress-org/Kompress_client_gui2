import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { requestConfirm } from "@/shared/utils/confirmService";
import { credentialChange, remainingCredentialChange, reviewSshChange, type ConnectionSave, type CredentialChange } from "./sshCredentialReview";
import { cn } from "@/shared/utils/utils";
import { useConnection } from "@/connection_management/store";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { confirmSshHostKey } from "./confirmSshHostKey";
import { translateError } from "@/i18n";
import { connectionsApi as api, type Connection, type SshTunnelAuthKind, type SshTunnelAuthStatus } from "./api";
import { buildSshEndpoint, deriveServerName, isAndroidPlatform, isSshEndpoint, normalizeServerAddress, parseSshEndpointParts, parseSshHostKeyMismatch, summarizeConnectionError } from "./errors";

export type ServerEditorFormProps = {
  initial?: Connection | null;
  authenticatedActive?: boolean;
  submitLabel?: string;
  onCancel?: () => void;
  onSaved: (saved: Connection, result: { online: boolean }) => void | Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
};

/** Summarized connection error with the raw text behind a collapsible "Technical details". */
export function ConnectionErrorSummary({ raw }: { raw: string }) {
  useUiLanguage();
  const summary = summarizeConnectionError(raw);
  // Unclassified failures (corrupt history, busy import, …) are clearer verbatim than as "Could not reach server".
  if (summary.kind === "generic") return <ErrorAlert>{raw}</ErrorAlert>;
  const title = uiMessage(summary.titleKey);
  const hint = uiMessage(summary.hintKey);
  const detail = summary.detail || raw;
  const sshMismatch = summary.kind === "ssh_host_key" ? parseSshHostKeyMismatch(raw) : null;
  const tone = summary.kind === "ssh_host_key" ? "warning" : "error";
  return <FeedbackAlert tone={tone}>
    <span className="block font-medium">{title}</span>
    {hint && <span className="mt-1 block">{hint}</span>}
    {(sshMismatch || (detail && detail !== title && detail !== hint)) && <details className="mt-2 break-all text-xs">
      <summary className="cursor-pointer font-medium">{uiMessage("blueprint-detail-technical")}</summary>
      {sshMismatch && <span className="mt-1 block space-y-1 font-mono">
        <span className="block">{uiMessage("conn-ssh-expected-key", { value: sshMismatch.expected })}</span>
        <span className="block">{uiMessage("conn-ssh-actual-key", { value: sshMismatch.actual })}</span>
      </span>}
      {detail && detail !== title && detail !== hint && <span className="mt-1 block font-mono">{detail}</span>}
    </details>}
  </FeedbackAlert>;
}

type FailedAttempt = { value: Connection; raw: string; remainingChange: CredentialChange };
type TransportMode = "direct" | "ssh";

export function ServerEditorForm({ initial = null, authenticatedActive = false, submitLabel, onCancel, onSaved, onDirtyChange }: ServerEditorFormProps) {
  useUiLanguage();
  const connectionBusy = useConnection((s) => s.busy);
  const android = isAndroidPlatform();
  const initialMode: TransportMode = initial?.endpoint && isSshEndpoint(initial.endpoint) ? "ssh" : "direct";
  const initialDirectEndpoint = initialMode === "direct" ? (initial?.endpoint ?? "") : "";
  const initialSshParts = parseSshEndpointParts(initialMode === "ssh" ? (initial?.endpoint ?? "") : "");
  const initialSshUser = initialSshParts.username;
  const initialSshHost = initialSshParts.host;
  const initialSshPort = initialSshParts.port || "22";
  const initialSshRemote = initialSshParts.remoteTarget || "127.0.0.1:50051";
  const defaultSshAuthKind: SshTunnelAuthKind = android ? "private_key" : "auto";

  const [mode, setMode] = useState<TransportMode>(initialMode);
  const [endpoint, setEndpoint] = useState(initialDirectEndpoint);
  const [sshUser, setSshUser] = useState(initialSshUser);
  const [sshHost, setSshHost] = useState(initialSshHost);
  const [sshPort, setSshPort] = useState(initialSshPort);
  const [sshRemoteTarget, setSshRemoteTarget] = useState(initialSshRemote);
  const [authStatus, setAuthStatus] = useState<SshTunnelAuthStatus | null>(null);
  const [authStatusEndpoint, setAuthStatusEndpoint] = useState<string | null>(null);
  const [loadedAuthKind, setLoadedAuthKind] = useState<SshTunnelAuthKind>(defaultSshAuthKind);
  const [sshAuthKind, setSshAuthKind] = useState<SshTunnelAuthKind>(defaultSshAuthKind);
  const [privateKeyPem, setPrivateKeyPem] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [sshPassword, setSshPassword] = useState("");
  const [name, setName] = useState(initial?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<FailedAttempt | null>(null);
  const [pendingFeedback, setPendingFeedback] = useState<{ error: string; failure: FailedAttempt | null } | null>(null);
  const draftId = useRef(initial?.id ?? crypto.randomUUID());
  const mounted = useRef(true);
  const authKindTouched = useRef(false);
  const dirtyListener = useRef(onDirtyChange);
  dirtyListener.current = onDirtyChange;

  const sshChanged = sshUser !== initialSshUser
    || sshHost !== initialSshHost
    || sshPort !== initialSshPort
    || sshRemoteTarget !== initialSshRemote
    || sshAuthKind !== loadedAuthKind
    || privateKeyPem !== ""
    || passphrase !== ""
    || sshPassword !== "";
  const dirty = name !== (initial?.name ?? "")
    || mode !== initialMode
    || (mode === "direct" ? endpoint !== initialDirectEndpoint : sshChanged);
  const disabled = busy || connectionBusy;
  const transportLocked = disabled || authenticatedActive;

  const currentSshEndpoint = mode === "ssh" && sshUser.trim() && sshHost.trim()
    ? buildSshEndpoint({ username: sshUser, host: sshHost, port: sshPort, remoteTarget: sshRemoteTarget })
    : "";
  const sameSavedSshEndpoint = Boolean(authStatusEndpoint && currentSshEndpoint === authStatusEndpoint);
  const hasSavedKey = sameSavedSshEndpoint && authStatus?.kind === "private_key";
  const hasSavedPassword = sameSavedSshEndpoint && authStatus?.kind === "password";
  const sshCredsSatisfied = !android
    || (sshAuthKind === "private_key" && (Boolean(privateKeyPem.trim()) || hasSavedKey))
    || (sshAuthKind === "password" && (Boolean(sshPassword) || hasSavedPassword));
  const canSubmit = authenticatedActive
    ? true
    : mode === "direct"
      ? Boolean(endpoint.trim())
      : Boolean(sshUser.trim() && sshHost.trim() && sshCredsSatisfied);
  const shownError = pendingFeedback?.error ?? error;
  const shownFailure = pendingFeedback?.failure ?? failure;
  const shownSshHostKeyMismatch = shownFailure ? parseSshHostKeyMismatch(shownFailure.raw) : null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; dirtyListener.current?.(false); };
  }, []);
  useEffect(() => { dirtyListener.current?.(dirty); }, [dirty]);
  useEffect(() => {
    if (initialMode !== "ssh" || !initial?.endpoint) return;
    let active = true;
    void api.sshTunnelAuthStatus(initial.endpoint)
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        setAuthStatusEndpoint(initial.endpoint);
        const resolvedKind: SshTunnelAuthKind = android && status.kind === "auto" ? "private_key" : status.kind;
        setLoadedAuthKind(resolvedKind);
        if (!authKindTouched.current) setSshAuthKind(resolvedKind);
      })
      .catch(() => { /* keep defaults when auth status cannot be queried */ });
    return () => { active = false; };
  }, [initialMode, initial?.endpoint, android]);

  function build(): Connection {
    // The active server's address is locked while signed in, so keep it byte-for-byte.
    const address = authenticatedActive && initial
      ? initial.endpoint
      : mode === "ssh"
        ? buildSshEndpoint({ username: sshUser, host: sshHost, port: sshPort, remoteTarget: sshRemoteTarget })
        : normalizeServerAddress(endpoint);
    return {
      id: draftId.current,
      name: name.trim() || deriveServerName(address),
      endpoint: address,
      server_id: initial?.server_id ?? null,
      last_connected_at: initial?.last_connected_at ?? null,
      remembered_username: initial?.remembered_username ?? null,
      managed: false,
    };
  }

  const guardSave = useGuardedAction(initial?.id, initial?.endpoint, authenticatedActive, connectionBusy, mode,
    endpoint, currentSshEndpoint, name, sshAuthKind, privateKeyPem, passphrase, sshPassword, authStatus, failure);
  const change = failure ? failure.remainingChange : mode === "ssh" && !authenticatedActive ? credentialChange(sshAuthKind,
    authKindTouched.current || (sameSavedSshEndpoint && !!authStatus && authStatus.kind !== "auto"),
    !!privateKeyPem.trim(), !!sshPassword) : null;

  async function guarded(work: (value: Connection) => Promise<void>, operation: ConnectionSave = "retry") {
    if (busy || useConnection.getState().busy) return;
    try {
      const value = operation === "test" ? build() : failure?.value;
      if (!value) return;
      await guardSave(async (isCurrent) => {
        if (authenticatedActive || !isSshEndpoint(value.endpoint)) return true;
        return reviewSshChange(change, operation, !initial,
          async () => (await api.sshTunnelAuthStatus(value.endpoint)).kind,
          async (risk) => {
            if (!isCurrent()) return false;
            const { host, port } = parseSshEndpointParts(value.endpoint);
            const target = host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`;
            const label = uiMessage(risk === "replace" ? "impact-ssh-replace" : risk === "clear" ? "impact-ssh-clear" : "conn-connect-and-save");
            return requestConfirm({
              title: uiMessage("impact-ssh-title", { target }),
              description: uiMessage(risk === "replace" ? "impact-ssh-replace-body" : risk === "clear" ? "impact-ssh-clear-body" : "impact-ssh-rollback"),
              children: <p className="text-sm">{uiMessage(operation === "retry" ? "conn-ssh-trust-host-key" : operation === "offline" ? "conn-save-offline" : "conn-connect-and-save")}</p>,
              confirmLabel: label,
              destructive: true,
            });
          });
      }, async () => {
        if (useConnection.getState().busy) return;
        setPendingFeedback({ error, failure });
        setBusy(true); setError("");
        try { await work(value); }
        finally {
          if (mounted.current) { setBusy(false); setTesting(false); setPendingFeedback(null); }
        }
      });
    } catch (err) { if (mounted.current) setError(translateError(err)); }
  }

  async function syncSshAuth(endpointAddress: string) {
    if (!change) return;
    if (change === "clear") {
      await api.clearSshTunnelAuth(endpointAddress);
      if (mounted.current) {
        setAuthStatus(null);
        setAuthStatusEndpoint(null);
        setLoadedAuthKind("auto");
      }
    } else if (sshAuthKind === "private_key") {
      const status = await api.saveSshTunnelAuth(endpointAddress, {
        kind: "private_key",
        private_key_pem: privateKeyPem.trim(),
        passphrase: passphrase || null,
      });
      if (mounted.current) {
        setAuthStatus(status);
        setAuthStatusEndpoint(endpointAddress);
        setLoadedAuthKind(status.kind);
      }
    } else if (sshAuthKind === "password" && sshPassword) {
      const status = await api.saveSshTunnelAuth(endpointAddress, {
        kind: "password",
        password: sshPassword,
      });
      if (mounted.current) {
        setAuthStatus(status);
        setAuthStatusEndpoint(endpointAddress);
        setLoadedAuthKind(status.kind);
      }
    }
  }

  async function saveAndTest(value: Connection) {
    setFailure(null);
    await syncSshAuth(value.endpoint);
    await api.save(value);
    if (!authenticatedActive) {
      setTesting(true);
      try { await api.test(value.id); }
      catch (err) {
        const raw = translateError(err);
        // A typo must not leave an unreachable entry behind: restore the previous state.
        try { if (initial) await api.save(initial); else await api.remove(value.id); } catch { /* keep the connection error visible */ }
        if (mounted.current) setFailure({ value, raw, remainingChange: remainingCredentialChange(change, !initial) });
        return;
      }
    }
    if (mounted.current) await onSaved(value, { online: true });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    void guarded(saveAndTest, "test");
  }

  function saveOffline() {
    const attempt = failure;
    if (!attempt) return;
    void guarded(async () => {
      await syncSshAuth(attempt.value.endpoint);
      await api.save(attempt.value);
      if (mounted.current) setFailure(null);
      if (mounted.current) await onSaved(attempt.value, { online: false });
    }, "offline");
  }

  const guardSshTrust = useActionGuard(failure, initial?.id, initial?.endpoint, initial?.managed, authenticatedActive, connectionBusy);
  function trustSshHostKeyAndRetry() {
    const attempt = failure;
    const mismatch = attempt ? parseSshHostKeyMismatch(attempt.raw) : null;
    if (!attempt || !mismatch || disabled || initial?.managed || authenticatedActive) return;
    void guardSshTrust(async isCurrent => {
      if (!await confirmSshHostKey(attempt.value.endpoint, mismatch) || !isCurrent()) return;
      await guarded(async () => {
        await api.trustSshHostKey(attempt.value.endpoint, mismatch.expected, mismatch.actual);
        if (isCurrent()) await saveAndTest(attempt.value);
      });
    });
  }

  const primaryLabel = authenticatedActive ? uiMessage("reports-save-changes") : submitLabel ?? uiMessage("conn-connect-and-save");

  const nameField = <div className="min-w-0 space-y-2">
    <Label htmlFor="connection-name">{uiMessage("ui-message-e09b37bcc4f3")}</Label>
    <Input id="connection-name" maxLength={120} value={name}
      onChange={(event) => { setName(event.target.value); setFailure(null); }}
      placeholder={uiMessage("ui-message-9e380d9991e6")} disabled={disabled} />
  </div>;

  return <form className="@container space-y-4" data-dirty={dirty ? "true" : undefined} onSubmit={submit} noValidate>
    <div className="grid grid-cols-2 rounded-lg border bg-muted p-1">
      <button
        type="button"
        aria-pressed={mode === "direct"}
        disabled={transportLocked}
        onClick={() => { setMode("direct"); setFailure(null); setError(""); }}
        className={cn(
          "h-(--control-height) min-w-0 truncate rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
          mode === "direct" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {uiMessage("conn-transport-direct")}
      </button>
      <button
        type="button"
        aria-pressed={mode === "ssh"}
        disabled={transportLocked}
        onClick={() => { setMode("ssh"); setFailure(null); setError(""); }}
        className={cn(
          "h-(--control-height) min-w-0 truncate rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
          mode === "ssh" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {uiMessage("conn-transport-ssh")}
      </button>
    </div>

    {mode === "direct" ? (
      <div className="grid gap-4 @xl:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <Label htmlFor="connection-endpoint">{uiMessage("ui-message-8be89710b2f1")}</Label>
        <Input id="connection-endpoint" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus required
          value={endpoint} onChange={(event) => { setEndpoint(event.target.value); setFailure(null); }}
          placeholder={uiMessage("conn-server-placeholder")} disabled={transportLocked}
          aria-invalid={failure ? true : undefined} />
        <p className="text-xs text-muted-foreground">{uiMessage("conn-address-auto-https")}</p>
        {authenticatedActive && <p className="text-xs text-muted-foreground">{uiMessage("ui-message-44ab06380f1c")}</p>}
      </div>
      {nameField}
      </div>
    ) : (
      <div className="space-y-4">
        <div className="grid gap-4 @xl:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="connection-ssh-user">{uiMessage("conn-ssh-user")}</Label>
          <Input
            id="connection-ssh-user"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            required
            value={sshUser}
            onChange={(event) => { setSshUser(event.target.value); setFailure(null); }}
            placeholder={uiMessage("conn-ssh-user-placeholder")}
            disabled={transportLocked}
            aria-invalid={failure ? true : undefined}
          />
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[1fr_6.5rem]">
          <div className="space-y-2">
            <Label htmlFor="connection-ssh-host">{uiMessage("conn-ssh-host")}</Label>
            <Input
              id="connection-ssh-host"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={sshHost}
              onChange={(event) => { setSshHost(event.target.value); setFailure(null); }}
              placeholder={uiMessage("conn-ssh-host-placeholder")}
              disabled={transportLocked}
              aria-invalid={failure ? true : undefined}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="connection-ssh-port">{uiMessage("conn-ssh-port")}</Label>
            <Input
              id="connection-ssh-port"
              inputMode="numeric"
              value={sshPort}
              onChange={(event) => { setSshPort(event.target.value); setFailure(null); }}
              placeholder="22"
              disabled={transportLocked}
            />
          </div>
        </div>
        </div>

        <div className="grid gap-4 @xl:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="connection-ssh-auth">{uiMessage("conn-ssh-auth-method")}</Label>
          <Select
            value={sshAuthKind}
            onValueChange={(value) => { authKindTouched.current = true; setSshAuthKind(value as SshTunnelAuthKind); setFailure(null); }}
            disabled={transportLocked}
          >
            <SelectTrigger id="connection-ssh-auth" className="w-full min-w-0 [&_[data-slot=select-value]]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!android && <SelectItem value="auto">{uiMessage("conn-ssh-auth-auto")}</SelectItem>}
              <SelectItem value="private_key">{uiMessage("conn-ssh-auth-key")}</SelectItem>
              <SelectItem value="password">{uiMessage("conn-ssh-auth-password")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {sshAuthKind === "private_key" && <>
          {/* Wide layouts put the passphrase beside the method and the pasted key on its own row below. */}
          <div className="min-w-0 space-y-2 @xl:order-last @xl:col-span-2">
            <Label htmlFor="connection-ssh-key">{uiMessage("conn-ssh-private-key")}</Label>
            {hasSavedKey && authStatus?.key_fingerprint && (
              <p className="break-all text-xs text-muted-foreground">
                {uiMessage("conn-ssh-key-saved", { fingerprint: authStatus.key_fingerprint })}
              </p>
            )}
            <Textarea
              id="connection-ssh-key"
              rows={4}
              className="font-mono text-xs"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={privateKeyPem}
              onChange={(event) => { setPrivateKeyPem(event.target.value); setFailure(null); }}
              placeholder={uiMessage("conn-ssh-private-key-placeholder")}
              disabled={transportLocked}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="connection-ssh-passphrase">{uiMessage("conn-ssh-passphrase")}</Label>
            <Input
              id="connection-ssh-passphrase"
              type="password"
              value={passphrase}
              onChange={(event) => { setPassphrase(event.target.value); setFailure(null); }}
              disabled={transportLocked}
            />
          </div>
        </>}

        {sshAuthKind === "password" && (
          <div className="min-w-0 space-y-2">
            <Label htmlFor="connection-ssh-password">{uiMessage("conn-ssh-password-label")}</Label>
            {hasSavedPassword && (
              <p className="text-xs text-muted-foreground">{uiMessage("conn-ssh-password-saved")}</p>
            )}
            <Input
              id="connection-ssh-password"
              type="password"
              value={sshPassword}
              onChange={(event) => { setSshPassword(event.target.value); setFailure(null); }}
              disabled={transportLocked}
            />
          </div>
        )}
        </div>

        <details className="rounded-md border px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-muted-foreground">{uiMessage("conn-ssh-advanced")}</summary>
          <div className="mt-3 space-y-2 pb-1">
            <Label htmlFor="connection-ssh-remote">{uiMessage("conn-ssh-remote-target")}</Label>
            <Input
              id="connection-ssh-remote"
              className="font-mono"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={sshRemoteTarget}
              onChange={(event) => { setSshRemoteTarget(event.target.value); setFailure(null); }}
              placeholder="127.0.0.1:50051"
              disabled={transportLocked}
            />
            <p className="text-xs text-muted-foreground">{uiMessage("conn-ssh-remote-target-help")}</p>
          </div>
        </details>

        {authenticatedActive && <p className="text-xs text-muted-foreground">{uiMessage("ui-message-44ab06380f1c")}</p>}

        <div className="grid gap-4 @xl:grid-cols-2">{nameField}</div>
      </div>
    )}

    {shownError && <ErrorAlert>{shownError}</ErrorAlert>}
    {shownFailure && <ConnectionErrorSummary raw={shownFailure.raw} />}

    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
      {onCancel && <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>{uiMessage("bank-cancel")}</Button>}
      {shownFailure && <Button type="button" variant="outline" disabled={disabled} onClick={saveOffline}>{uiMessage("conn-save-offline")}</Button>}
      {shownFailure && shownSshHostKeyMismatch && !initial?.managed && !authenticatedActive && (
        <Button type="button" variant="outline" disabled={disabled} onClick={trustSshHostKeyAndRetry}>
          {uiMessage("conn-ssh-trust-host-key")}
        </Button>
      )}
      <Button type="submit" disabled={disabled || !canSubmit} aria-busy={testing}>
        <span className="inline-grid place-items-center">
          <span className={cn("col-start-1 row-start-1", testing && "invisible")}>{primaryLabel}</span>
          {!authenticatedActive && <span className={cn("col-start-1 row-start-1 inline-flex items-center gap-2", !testing && "invisible")}>
            <Loader2 className={testing ? "animate-spin" : undefined} aria-hidden />
            {uiMessage("conn-connecting-action")}
          </span>}
        </span>
      </Button>
    </div>
  </form>;
}
