import { translate as uiMessage } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/auth/ssh_auth/AgentSelector";
import { sshAuth } from "@/auth/ssh_auth/api";
import { translate as tr, translateError } from "@/i18n";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { authApi } from "@/auth/api";
import type { AuthSession } from "@/shared/api/transport";
import { connectionsApi, type Connection } from "@/connection_management/api";
import { defaultDeviceLabel, isAndroidPlatform, parseSshHostKeyMismatch, summarizeConnectionError } from "@/connection_management/errors";
import { ServerPicker } from "@/connection_management/ServerPicker";
import { openSavedConnection } from "@/connection_management/workflow";
import { twoFactor, type CodeKind } from "@/auth/two_factor/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { BrandLogo } from "@/shared/ui/brand-logo";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { useTranslation } from "@/i18n";
import { ChevronDown, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { RefreshButton } from "@/shared/layout/RefreshButton";

/** Signing back in over the mounted app, so the session goes back to it instead of a new page. */
type ResumeSignIn = {
  acceptSession: (session: AuthSession) => Promise<void>;
  active: () => boolean;
  notice: ReactNode;
};

type ServerTone = "ready" | "busy" | "warning" | "error";

export default function LoginPage({ resume }: { resume?: ResumeSignIn }) {
  const nav = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const conn = useConnection();
  const { t } = useTranslation();
  const [sshSelection, setSshSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [username, setUsername] = useState(() => useConnection.getState().active?.remembered_username ?? "");
  const [deviceLabel, setDeviceLabel] = useState(() => defaultDeviceLabel());
  const [renamingDevice, setRenamingDevice] = useState(false);
  const [remember, setRemember] = useState(false);
  const [allowPersistent, setAllowPersistent] = useState(false);
  const [password, setPassword] = useState("");
  const [loginMethod, setLoginMethod] = useState<"password" | "ssh">("password");
  const [secondFactor, setSecondFactor] = useState(false);
  const [code, setCode] = useState("");
  const [codeKind, setCodeKind] = useState<CodeKind>("authenticator");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [trustOpen, setTrustOpen] = useState(false);
  const [trustBusy, setTrustBusy] = useState(false);
  const [identifierError, setIdentifierError] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<Connection | null>(null);
  const [pickerError, setPickerError] = useState("");
  const identifierRef = useRef<HTMLInputElement>(null);
  const requestInFlight = useRef(false);
  /** The username last filled in from a saved server, so a server switch only replaces what the user did not type. */
  const prefilled = useRef<{ id: string | null; value: string }>({ id: conn.active?.id ?? null, value: conn.active?.remembered_username ?? "" });
  const signedIn = () => resume ? !resume.active() : useAuth.getState().authenticated;
  const connectionBusy = conn.busy || conn.status === "connecting";
  const connectionReady = conn.status === "ready" && !connectionBusy;
  const busy = auth.busy || connectionBusy;
  const sshAvailable = !isAndroidPlatform();
  const method = sshAvailable ? loginMethod : "password";
  const locationState = location.state as { returnTo?: unknown; reconnect?: unknown } | null;
  const requestedReturnTo = locationState?.returnTo;
  const shouldReconnect = locationState?.reconnect === true;
  const returnTo = typeof requestedReturnTo === "string" && requestedReturnTo.startsWith("/") && !requestedReturnTo.startsWith("//")
    && requestedReturnTo !== "/login" && requestedReturnTo !== "/register"
    ? requestedReturnTo
    : "/home";

  useEffect(() => {
    if (resume || !shouldReconnect || requestInFlight.current) return;
    requestInFlight.current = true;
    nav(location.pathname, { replace: true, state: requestedReturnTo ? { returnTo: requestedReturnTo } : null });
    void openSavedConnection({
      connect: connectionsApi.retry,
      view: useConnection.getState(),
      acceptSession: finishLogin,
      formatError: translateError,
    }).finally(() => { requestInFlight.current = false; });
  }, [shouldReconnect, resume]);

  useEffect(() => {
    const id = conn.active?.id ?? null;
    const remembered = conn.active?.remembered_username ?? "";
    const last = prefilled.current;
    if (last.id === id && last.value === remembered) return;
    setUsername((current) => current === "" || current === last.value ? remembered : current);
    prefilled.current = { id, value: remembered };
  }, [conn.active?.id, conn.active?.remembered_username]);

  useEffect(() => {
    try { setRemember(localStorage.getItem(`security:remember:${conn.endpoint}:${username.trim()}`) === "yes"); }
    catch { setRemember(false); }
  }, [conn.endpoint, username]);

  useEffect(() => {
    let active = true;
    setAllowPersistent(false);
    if (connectionReady) void twoFactor.settings().then(policy => { if (active) setAllowPersistent(policy.allow_persistent_sign_in); }).catch(() => {});
    return () => { active = false; };
  }, [connectionReady, conn.endpoint]);

  // Re-check a reachable server when the window regains focus. Error and picker screens never
  // refresh on their own, so they cannot change under the user's cursor; they offer Retry instead.
  useEffect(() => {
    const id = conn.active?.id;
    if (!id || conn.status !== "ready" || conn.busy || conn.identityChange || secondFactor) return;
    let active = true;
    const check = async () => {
      if (!active || requestInFlight.current || signedIn() || useAuth.getState().busy || useConnection.getState().busy) return;
      requestInFlight.current = true;
      try {
        await openSavedConnection({
          connect: connectionsApi.retry,
          view: useConnection.getState(),
          acceptSession: finishLogin,
          formatError: translateError,
          isCurrent: () => active && useConnection.getState().active?.id === id,
          background: true,
        });
      } finally { requestInFlight.current = false; }
    };
    // Over the mounted app the server may already hold a remembered session for this device.
    if (resume) void check();
    const focus = () => { void check(); };
    window.addEventListener("focus", focus);
    return () => { active = false; window.removeEventListener("focus", focus); };
  }, [conn.active?.id, conn.status, conn.busy, conn.identityChange, secondFactor]);

  function rememberDevice(checked: boolean) {
    setRemember(checked);
    try { localStorage.setItem(`security:remember:${conn.endpoint}:${username.trim()}`, checked ? "yes" : "no"); } catch {}
  }

  function openPicker(editing: Connection | null = null) {
    setEditingServer(editing);
    setPickerError("");
    setPickerOpen(true);
  }

  function closePicker() {
    setPickerOpen(false);
    setEditingServer(null);
    setPickerError("");
  }

  async function handleSelectServer(server: Connection) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setError("");
    try {
      await connectionsApi.selectUnauthenticated(server.id);
      closePicker();
      await openSavedConnection({
        connect: connectionsApi.retry,
        view: useConnection.getState(),
        acceptSession: finishLogin,
        formatError: translateError,
      });
    } catch (failure) {
      setPickerError(translateError(failure));
    } finally {
      requestInFlight.current = false;
    }
  }

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    if (requestInFlight.current || auth.busy || conn.busy) return;
    if (!username.trim()) {
      setIdentifierError(true);
      identifierRef.current?.focus();
      return;
    }
    requestInFlight.current = true;
    setIdentifierError(false);
    auth.setBusy(true); setError(""); conn.setSessionError("");
    try {
      await openSavedConnection({
        connect: connectionsApi.connect,
        view: useConnection.getState(),
        acceptSession: finishLogin,
        formatError: translateError,
      });
      if (signedIn() || useConnection.getState().status !== "ready") return;
      const policy = await twoFactor.settings();
      setAllowPersistent(policy.allow_persistent_sign_in);
      const persistent = remember && policy.allow_persistent_sign_in;
      const device = deviceLabel.trim() || defaultDeviceLabel();
      const res = method === "ssh"
        ? await sshAuth.login(username.trim(), sshSelection.fingerprint, sshSelection.agent, persistent, device)
        : await authApi.login(username.trim(), password || "", persistent, device);
      setPassword("");
      if (res.kind === "second_factor") { setSecondFactor(true); setCode(""); return; }
      await finishLogin(res.session);
    } catch (err: any) {
      setError(translateError(err));
    } finally { auth.setBusy(false); requestInFlight.current = false; }
  }

  async function finishLogin(res: AuthSession) {
      if (resume) { await resume.acceptSession(res); return; }
      auth.setRequiresSecuritySetup(res.requires_security_setup);
      useWorkspace.getState().resumeRecordBuffers(res.server_id, res.user_id);
      auth.setUser(res.username, res.role, res.timezone, res.phone_country, res.server_id, res.user_id);
      auth.setPermissions([]);
      try {
        const snap: any = await authApi.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      auth.setAuthenticated(true);
      nav(returnTo, { replace: true });
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (requestInFlight.current || busy) return;
    requestInFlight.current = true; auth.setBusy(true); setError("");
    try { await finishLogin(await twoFactor.complete(code, codeKind)); }
    catch (err) { setError(translateError(err)); }
    finally { setCode(""); auth.setBusy(false); requestInFlight.current = false; }
  }

  async function retryConnection() {
    if (requestInFlight.current || busy) return;
    requestInFlight.current = true;
    setError("");
    try {
      await openSavedConnection({
        connect: connectionsApi.retry,
        view: useConnection.getState(),
        acceptSession: finishLogin,
        formatError: translateError,
      });
      if (useConnection.getState().identityChange && !useConnection.getState().active?.managed) setTrustOpen(true);
    } finally { requestInFlight.current = false; }
  }

  async function trustServerIdentity() {
    const change = conn.identityChange;
    if (!change || requestInFlight.current) return;
    requestInFlight.current = true;
    setTrustBusy(true);
    setError("");
    try {
      await connectionsApi.trustIdentity(change.connectionId, change.expected, change.actual, change.endpoint);
      conn.setIdentityChange(null);
      setTrustOpen(false);
      await openSavedConnection({
        connect: connectionsApi.connect,
        view: useConnection.getState(),
        acceptSession: finishLogin,
        formatError: translateError,
      });
    } catch (failure) { setError(translateError(failure)); }
    finally { setTrustBusy(false); requestInFlight.current = false; }
  }

  async function trustSshHostKey(endpoint: string, expected: string, actual: string) {
    if (requestInFlight.current || busy || trustBusy) return;
    requestInFlight.current = true;
    setTrustBusy(true);
    setError("");
    let trusted = false;
    try {
      await connectionsApi.trustSshHostKey(endpoint, expected, actual);
      trusted = true;
    } catch (failure) { setError(translateError(failure)); }
    finally { setTrustBusy(false); requestInFlight.current = false; }
    if (trusted) await retryConnection();
  }

  const shell = (children: ReactNode) => (
    <div className="h-dvh min-w-0 overflow-y-auto bg-muted">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center p-3 sm:p-6">{children}</div>
    </div>
  );

  const brand = <BrandLogo role="img" aria-label={tr("gui-kompress")} className="h-5 justify-self-start text-[#0000ff] dark:text-foreground" />;

  /** The saved server this sign-in goes to; opens the inline picker unless the app is signing back in. */
  const serverBar = (tone: ServerTone) => {
    const statusLabel = tone === "busy" ? uiMessage("ui-message-7cb17add5d4c")
      : tone === "ready" ? uiMessage("ui-message-e2a524866d33")
      : tone === "warning" ? uiMessage("ui-message-09eab8cc81ee")
      : uiMessage("ui-message-b0f398a57ea3");
    const dotColor = tone === "ready" ? "bg-success" : tone === "warning" ? "bg-warning" : "bg-destructive";
    const content = <>
      {tone === "busy"
        ? <LoaderCircle aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
        : <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dotColor}`} />}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-medium">{conn.active?.name ?? uiMessage("ui-message-89d099e88aef")}</span>
        {conn.endpoint && <span id="login-endpoint" className="block truncate font-mono text-xs text-muted-foreground">{conn.endpoint}</span>}
      </span>
      <span id="login-connection-status" role="status" aria-live="polite" aria-atomic="true" className="sr-only">{statusLabel}</span>
    </>;
    const frame = "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg border bg-background px-3 py-2";
    if (resume) return <div className={frame}>{content}</div>;
    return (
      <button type="button" className={`${frame} text-left transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60`}
        disabled={auth.busy || trustBusy} onClick={() => openPicker()}>
        {content}
        <span className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-muted-foreground">
          {t("conn-switch-server")}
          <ChevronDown aria-hidden="true" className="size-3.5" />
        </span>
      </button>
    );
  };

  const confirmTrust = (
    <ConfirmDialog open={trustOpen && !!conn.identityChange} onOpenChange={setTrustOpen} title={uiMessage("ui-message-7ec91442dee6")}
      description={uiMessage("connection-trust-description", { endpoint: conn.identityChange?.endpoint ?? conn.endpoint })}
      confirmLabel={uiMessage("ui-message-ddf01f56f42f")} busy={trustBusy} onConfirm={() => void trustServerIdentity()}>
      <details className="break-all text-sm">
        <summary className="cursor-pointer font-medium">{uiMessage("blueprint-detail-technical")}</summary>
        <div className="mt-2 space-y-2">
          <p>{uiMessage("connection-address-detail", { value: conn.identityChange?.endpoint ?? "" })}</p>
          <p>{uiMessage("connection-previous-id", { value: conn.identityChange?.expected ?? "" })}</p>
          <p>{uiMessage("connection-current-id", { value: conn.identityChange?.actual ?? "" })}</p>
        </div>
      </details>
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </ConfirmDialog>
  );

  if (secondFactor) return shell(
    <Card className="w-full min-w-0">
      <CardHeader className="max-sm:px-4"><CardTitle className="flex items-center gap-1.5">{uiMessage("ui-message-7c00476e6d90")}<Hint id="ui-message-ee0b98132eca" /></CardTitle></CardHeader>
      <CardContent className="max-sm:px-4"><form onSubmit={verifyCode} className="space-y-4">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Label htmlFor="login-factor-code">{codeKind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
        <Input id="login-factor-code" autoFocus autoComplete="one-time-code" inputMode={codeKind === "authenticator" ? "numeric" : "text"}
          className="max-sm:min-h-11" value={code} onChange={e => setCode(e.target.value)} disabled={busy} maxLength={64} />
        <div className="flex items-center gap-2"><Checkbox id="login-recovery-code" checked={codeKind === "recovery"} disabled={busy}
          onCheckedChange={checked => { setCodeKind(checked === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="login-recovery-code" className="max-sm:leading-snug">{uiMessage("ui-message-883b556c7c47")}</Label></div>
        <div className="flex gap-2 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1"><Button disabled={busy || !code.trim()}>{uiMessage("ui-message-7a970cb4533f")}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={async () => {
            auth.setBusy(true);
            try { await twoFactor.cancel(); } catch {}
            finally { setSecondFactor(false); setCode(""); setError(""); auth.setBusy(false); }
          }}>{uiMessage("ui-message-7526ebb7b96c")}</Button></div>
      </form></CardContent>
    </Card>
  );

  // A first launch without saved servers fails to reach the local default server; that is not an
  // error worth showing, so it lands on the picker. Only the picker's own failures are shown there.
  const showPicker = !resume && (pickerOpen || (!connectionBusy && !conn.identityChange && (conn.status === "choose" || !conn.active)));
  const showRecovery = !showPicker && (!!conn.identityChange || (!connectionBusy && conn.status !== "ready"));
  // Signing in reconnects first; keep the form while it does instead of flashing the connecting card.
  const showConnecting = !showPicker && !showRecovery && connectionBusy && !(conn.active && auth.busy);

  if (showPicker) return shell(
    <Card className="w-full min-w-0 gap-4 py-5 sm:py-6">
      <CardHeader className="min-w-0 px-4 sm:px-6">{brand}</CardHeader>
      <CardContent className="min-w-0 px-4 sm:px-6">
        <ServerPicker
          activeId={conn.active?.id}
          initialEditing={editingServer}
          onBack={pickerOpen && conn.active ? closePicker : undefined}
          onSelectServer={handleSelectServer}
          externalError={pickerError}
        />
      </CardContent>
    </Card>
  );

  if (showConnecting) return shell(
    <Card className="w-full min-w-0 gap-4 py-5 sm:py-6">
      <CardHeader className="min-w-0 px-4 sm:px-6">{brand}</CardHeader>
      <CardContent className="min-w-0 space-y-4 px-4 sm:px-6">
        {resume?.notice}
        {conn.active && serverBar("busy")}
        <div role="status" aria-live="polite" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
          {t("conn-connecting-action")}
        </div>
      </CardContent>
    </Card>
  );

  if (showRecovery) {
    const identity = conn.identityChange;
    const summary = identity ? null : summarizeConnectionError(conn.error);
    const isSshHostKey = !identity && summary?.kind === "ssh_host_key";
    const sshMismatch = isSshHostKey ? parseSshHostKeyMismatch(conn.error) : null;
    const canTrustSshHostKey = Boolean(isSshHostKey && sshMismatch && conn.active && !conn.active.managed);
    return (<>
      {shell(
        <Card className="w-full min-w-0 gap-4 py-5 sm:py-6">
          <CardHeader className="min-w-0 px-4 sm:px-6">{brand}</CardHeader>
          <CardContent className="min-w-0 space-y-4 px-4 sm:px-6">
            {resume?.notice}
            {serverBar(identity || isSshHostKey ? "warning" : "error")}
            {identity ? (
              <FeedbackAlert tone="warning">
                <div className="space-y-2 whitespace-normal">
                  <p className="font-semibold">{t("conn-err-identity-title")}</p>
                  <p>{t("conn-err-identity-hint")}</p>
                  {conn.active?.managed && <p>{uiMessage("ui-message-f2eabda076f4")}</p>}
                  <details className="break-all text-sm">
                    <summary className="cursor-pointer font-medium">{uiMessage("blueprint-detail-technical")}</summary>
                    <div className="mt-2 space-y-1">
                      <p>{uiMessage("connection-address-detail", { value: identity.endpoint })}</p>
                      <p>{uiMessage("connection-previous-id", { value: identity.expected })}</p>
                      <p>{uiMessage("connection-current-id", { value: identity.actual })}</p>
                    </div>
                  </details>
                </div>
              </FeedbackAlert>
            ) : summary && (
              <FeedbackAlert tone={isSshHostKey ? "warning" : "error"}>
                <div className="space-y-2 whitespace-normal">
                  <p className="font-semibold">{uiMessage(summary.titleKey)}</p>
                  <p>{uiMessage(summary.hintKey)}</p>
                  {(sshMismatch || summary.detail) && <details className="break-all text-sm">
                    <summary className="cursor-pointer font-medium">{uiMessage("blueprint-detail-technical")}</summary>
                    {sshMismatch && <div className="mt-2 space-y-1 font-mono text-xs">
                      <p>{uiMessage("conn-ssh-expected-key", { value: sshMismatch.expected })}</p>
                      <p>{uiMessage("conn-ssh-actual-key", { value: sshMismatch.actual })}</p>
                    </div>}
                    {summary.detail && <p className="mt-2 max-h-32 overflow-y-auto break-words font-mono text-xs leading-normal">{summary.detail}</p>}
                  </details>}
                </div>
              </FeedbackAlert>
            )}
            {error && <ErrorAlert descriptionClassName="break-words leading-normal">{error}</ErrorAlert>}
            <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:[&>button]:min-h-11 max-sm:[&>button]:w-full">
              {identity && !conn.active?.managed && <Button type="button" disabled={busy || trustBusy} onClick={() => setTrustOpen(true)}>{uiMessage("ui-message-ddf01f56f42f")}</Button>}
              {canTrustSshHostKey && conn.active && sshMismatch && (
                <Button type="button" disabled={busy || trustBusy} onClick={() => void trustSshHostKey(conn.active!.endpoint, sshMismatch.expected, sshMismatch.actual)}>
                  {trustBusy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
                  {t("conn-ssh-trust-host-key")}
                </Button>
              )}
              {identity
                ? <RefreshButton onRefresh={retryConnection} loading={connectionBusy} disabled={auth.busy || trustBusy} label={uiMessage("ui-message-eccee4ef9458")} />
                : <Button type="button" variant={canTrustSshHostKey ? "outline" : "default"} disabled={busy || trustBusy} onClick={() => void retryConnection()}>
                    {connectionBusy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
                    {uiMessage("ui-message-eccee4ef9458")}
                  </Button>}
              {!identity && !resume && conn.active && !conn.active.managed && <Button type="button" variant="outline" disabled={busy || trustBusy} onClick={() => openPicker(conn.active)}>{t("conn-edit-address")}</Button>}
              {!resume && <Button type="button" variant="outline" disabled={busy || trustBusy} onClick={() => openPicker()}>{identity ? uiMessage("ui-message-9403bfa5c0bf") : t("conn-switch-server")}</Button>}
            </div>
          </CardContent>
        </Card>
      )}
      {confirmTrust}
    </>);
  }

  return (<>
    {shell(
      <Card className="w-full min-w-0 gap-5 py-5 sm:gap-6 sm:py-6">
        <CardHeader className="min-w-0 gap-2 px-4 sm:px-6">
          {brand}
          <CardTitle className="flex items-center gap-1.5 break-words text-2xl leading-tight">{t("login-welcome")}<Hint id="login-description" /></CardTitle>
        </CardHeader>
        <CardContent className="min-w-0 space-y-4 px-4 sm:px-6">
          {resume?.notice}
          {serverBar(connectionBusy ? "busy" : "ready")}
          <form id="login-form" onSubmit={(event) => void onLogin(event)} aria-busy={auth.busy} className="space-y-4" noValidate>
            {(error || conn.sessionError) && <ErrorAlert descriptionClassName="break-words leading-normal">{error || conn.sessionError}</ErrorAlert>}
            <div className="min-w-0 space-y-2">
              <Label htmlFor="login-identifier" className="h-auto whitespace-normal break-words leading-normal">{t("login-username-or-email")}</Label>
              <Input
                ref={identifierRef}
                id="login-identifier"
                name="username"
                className="min-h-11"
                placeholder={tr("gui-you-example-com")}
                value={username}
                onChange={(e) => { setUsername(e.target.value); setIdentifierError(false); setError(""); }}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                disabled={auth.busy}
                aria-invalid={identifierError}
                aria-describedby={identifierError ? "login-identifier-error" : undefined}
                autoFocus={!username || method === "ssh"}
              />
              {identifierError && <p id="login-identifier-error" role="alert" className="text-sm text-destructive-text">{t("login-error-identifier-required")}</p>}
            </div>
            {method === "ssh" ? (
              <div className="min-w-0 space-y-2">
                <AgentSelector id="ssh-login" value={sshSelection} onChange={setSshSelection} disabled={busy} autoLoad />
              </div>
            ) : (
              <div className="min-w-0 space-y-2">
                <Label htmlFor="login-password" className="h-auto whitespace-normal break-words leading-normal">
                  {t("login-password")}
                  {" "}
                  <span className="font-normal text-muted-foreground">{t("login-optional")}</span>
                </Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    name="password"
                    className="min-h-11 pr-12"
                    type={showPassword ? "text" : "password"}
                    placeholder={t("login-password-placeholder")}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(""); }}
                    autoComplete="current-password"
                    disabled={auth.busy}
                    autoFocus={!!username}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full w-11 hover:bg-transparent"
                    aria-label={t(showPassword ? "login-hide-password" : "login-show-password")}
                    aria-controls="login-password"
                    aria-pressed={showPassword}
                    disabled={auth.busy}
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </Button>
                </div>
              </div>
            )}
            {allowPersistent && <div className="space-y-2">
              <div className="flex min-h-11 items-center gap-2 sm:min-h-0">
                <Checkbox id="login-remember" checked={remember} onCheckedChange={(checked) => rememberDevice(checked === true)} disabled={busy} />
                <Label htmlFor="login-remember" className="max-sm:leading-snug">{uiMessage("ui-message-d9d4d44d70f8")}</Label>
              </div>
              {remember && <div className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
                {renamingDevice ? (
                  <div className="space-y-2">
                    <Label htmlFor="login-device-name">{uiMessage("ui-message-155106be1173")}</Label>
                    <div className="flex gap-2">
                      <Input id="login-device-name" autoFocus className="min-h-10 min-w-0 flex-1" value={deviceLabel} maxLength={120} disabled={busy}
                        onChange={(e) => setDeviceLabel(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setRenamingDevice(false); } }} />
                      <Button type="button" variant="outline" className="min-h-10" disabled={busy} onClick={() => setRenamingDevice(false)}>{t("login-device-done")}</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-muted-foreground">{t("login-recognized-as", { device: deviceLabel.trim() || defaultDeviceLabel() })}</span>
                    <Button type="button" variant="link" className="h-auto shrink-0 p-0 max-sm:min-h-10" disabled={busy} onClick={() => setRenamingDevice(true)}>{t("login-device-rename")}</Button>
                  </div>
                )}
              </div>}
            </div>}
            <Button type="submit" className="h-auto min-h-11 w-full whitespace-normal py-2 text-center" disabled={auth.busy || conn.busy || !!conn.identityChange || (method === "ssh" && !sshSelection.fingerprint)}>
              {auth.busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
              {auth.busy ? t("login-signing-in") : method === "ssh" ? uiMessage("ui-message-1199444ef0c7") : t("login-title")}
            </Button>
          </form>
          {(sshAvailable || !resume) && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-4 text-sm">
            {sshAvailable && <div className="flex items-center gap-1">
              <Button type="button" variant="link" className="h-auto p-0 text-muted-foreground max-sm:min-h-11" disabled={auth.busy}
                onClick={() => { setLoginMethod((value) => value === "ssh" ? "password" : "ssh"); setError(""); }}>
                {loginMethod === "ssh" ? t("login-use-password") : t("login-use-ssh")}
              </Button>
              <Hint id="ui-message-9babec3bc58d" />
            </div>}
            {!resume && <div className="ml-auto flex items-center gap-1.5">
              {!sshAvailable && <span className="text-muted-foreground">{t("login-new-here")}</span>}
              <Button type="button" variant="link" className="h-auto p-0 max-sm:min-h-11" disabled={busy || !connectionReady} onClick={() => nav("/register")}>
                {t("login-create-account")}
              </Button>
            </div>}
          </div>}
        </CardContent>
      </Card>
    )}
    {confirmTrust}
  </>);
}
