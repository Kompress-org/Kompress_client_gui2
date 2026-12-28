import { translate as uiMessage } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/auth/ssh_auth/AgentSelector";
import { sshAuth } from "@/auth/ssh_auth/api";
import { translate as tr, translateError } from "@/i18n";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { authApi } from "@/auth/api";
import type { AuthSession } from "@/shared/api/transport";
import { connectionsApi, type Connection } from "@/connection_management/api";
import { defaultDeviceLabel, isAndroidPlatform, isSshEndpoint, parseSshHostKeyMismatch, summarizeConnectionError } from "@/connection_management/errors";
import { ServerPicker } from "@/connection_management/ServerPicker";
import { AuthFrame } from "@/auth/AuthFrame";
import { openSavedConnection } from "@/connection_management/workflow";
import { confirmSshHostKey } from "@/connection_management/confirmSshHostKey";
import { useActionGuard } from "@/shared/utils/useActionGuard";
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
import { useInteractionDialog } from "@/shared/layout/ConfirmDialogProvider";
import { InteractionDialog } from "@/shared/layout/InteractionDialog";
import { DialogPortalContainer } from "@/shared/ui/dialog";
import { useTranslation } from "@/i18n";
import { Check, ChevronsUpDown, CircleAlert, Eye, EyeOff, LoaderCircle, Pencil, RotateCw, TriangleAlert } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { cn } from "@/shared/utils/utils";

/** Signing back in over the mounted app, so the session goes back to it instead of a new page. */
type ResumeSignIn = {
  acceptSession: (session: AuthSession) => Promise<void>;
  active: () => boolean;
  notice: ReactNode;
};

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
  const [persistentServer, setPersistentServer] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [loginMethod, setLoginMethod] = useState<"password" | "ssh">("password");
  const [secondFactor, setSecondFactor] = useState(false);
  const [code, setCode] = useState("");
  const [codeKind, setCodeKind] = useState<CodeKind>("authenticator");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submittedError, setSubmittedError] = useState("");
  const [trustOpen, setTrustOpen] = useState(false);
  const lockPortal = useRef<HTMLDivElement>(null);
  const lockDialog = useInteractionDialog();
  const [trustBusy, setTrustBusy] = useState(false);
  const [identifierError, setIdentifierError] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<Connection | null>(null);
  const [pickerEditing, setPickerEditing] = useState(false);
  const [pickerError, setPickerError] = useState("");
  const identifierRef = useRef<HTMLInputElement>(null);
  const requestInFlight = useRef(false);
  /** The username last filled in from a saved server, so a server switch only replaces what the user did not type. */
  const prefilled = useRef<{ id: string | null; value: string }>({ id: conn.active?.id ?? null, value: conn.active?.remembered_username ?? "" });
  const signedIn = () => resume ? !resume.active() : useAuth.getState().authenticated;
  const connectionBusy = conn.busy || conn.status === "connecting";
  const connectionReady = conn.status === "ready" && !connectionBusy;
  const serverKey = JSON.stringify([conn.active?.id, conn.endpoint]);
  const allowPersistent = persistentServer === serverKey;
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
    // Keep the same server's device controls mounted while signing in. Submission checks policy afresh.
    if (auth.busy || connectionBusy || secondFactor) return;
    if (!connectionReady) {
      setPersistentServer(null);
      return;
    }
    let active = true;
    void twoFactor.settings().then(policy => {
      if (active) setPersistentServer(policy.allow_persistent_sign_in ? serverKey : null);
    }).catch(() => { if (active) setPersistentServer(null); });
    return () => { active = false; };
  }, [auth.busy, connectionBusy, connectionReady, secondFactor, serverKey]);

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
    setPickerEditing(editing !== null);
    setPickerError("");
    setPickerOpen(true);
  }

  function closePicker() {
    setPickerOpen(false);
    setEditingServer(null);
    setPickerEditing(false);
    setPickerError("");
  }

  async function handleSelectServer(server: Connection) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setError("");
    try {
      await connectionsApi.selectUnauthenticated(server.id);
      conn.setActive(server);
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
    setSubmittedError(formError);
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
    } finally { setSubmittedError(""); auth.setBusy(false); requestInFlight.current = false; }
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
    requestInFlight.current = true; auth.setBusy(true);
    try { await finishLogin(await twoFactor.complete(code, codeKind)); }
    catch (err) { setError(translateError(err)); }
    finally { setCode(""); auth.setBusy(false); requestInFlight.current = false; }
  }

  async function retryConnection() {
    if (requestInFlight.current || busy) return;
    requestInFlight.current = true;
    setError("");
    if (retryInPlace) conn.setBusy(true);
    try {
      await openSavedConnection({
        connect: connectionsApi.retry,
        view: useConnection.getState(),
        acceptSession: finishLogin,
        formatError: translateError,
        background: retryInPlace,
      });
      if (useConnection.getState().identityChange && !useConnection.getState().active?.managed) setTrustOpen(true);
    } finally {
      if (retryInPlace) conn.setBusy(false);
      requestInFlight.current = false;
    }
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

  const guardSshTrust = useActionGuard(conn.active, conn.endpoint, conn.status, conn.error, conn.identityChange, busy, pickerOpen);
  function trustSshHostKey() {
    const server = conn.active;
    const mismatch = parseSshHostKeyMismatch(conn.error);
    if (!server || server.managed || !mismatch || requestInFlight.current || busy || trustBusy) return;
    return guardSshTrust(async isCurrent => {
      if (!await confirmSshHostKey(server.endpoint, mismatch, resume ? lockDialog.askInteraction : undefined)) return;
      if (!isCurrent() || signedIn() || requestInFlight.current || useConnection.getState().active !== server) return;
      requestInFlight.current = true;
      setTrustBusy(true);
      setError("");
      try {
        await connectionsApi.trustSshHostKey(server.endpoint, mismatch.expected, mismatch.actual);
      } catch (failure) {
        if (isCurrent()) setError(translateError(failure));
        return;
      } finally { setTrustBusy(false); requestInFlight.current = false; }
      if (isCurrent() && !signedIn()) await retryConnection();
    });
  }

  // Anchored to the top, not centred: when a section grows or shrinks only what is below it moves.
  const brand = <BrandLogo role="img" aria-label={tr("gui-kompress")} className="h-5 justify-self-start text-[#0000ff] dark:text-foreground" />;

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

  // Switching away from a saved server happens inside the server panel, next to the form.
  const pickerInPanel = !resume && pickerOpen && !!conn.active;
  // Adding or editing a server needs the whole card; the sign-in form returns with the list.
  const editorInPanel = pickerInPanel && pickerEditing;
  // A first launch without saved servers fails to reach the local default server; that is not an
  // error worth showing, so it lands on the picker. Only the picker's own failures are shown there.
  const showPicker = !resume && !pickerInPanel && (pickerOpen || (!connectionBusy && !conn.identityChange && (conn.status === "choose" || !conn.active)));

  if (showPicker) return (
    <AuthFrame>
    <Card className="w-full min-w-0 gap-4 overflow-hidden py-5 sm:py-6">
      <CardHeader className="min-w-0 shrink-0 px-4 sm:px-6">{brand}</CardHeader>
      <CardContent className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pb-1 sm:px-6">
        <ServerPicker
          activeId={conn.active?.id}
          initialEditing={editingServer}
          onBack={pickerOpen && conn.active ? closePicker : undefined}
          onSelectServer={handleSelectServer}
          externalError={pickerError}
        />
      </CardContent>
    </Card>
    </AuthFrame>
  );

  const identity = conn.identityChange;
  // Only keep ordinary connection failures visible. Trust challenges use the normal reconnect flow.
  const retryInPlace = conn.status === "error" && !identity && !conn.sessionError && !isSshEndpoint(conn.endpoint)
    && ["refused", "timeout", "dns", "generic"].includes(summarizeConnectionError(conn.error).kind);
  const recovering = retryInPlace || !!identity || (!connectionBusy && conn.status !== "ready");
  // Signing in reconnects first; the panel keeps showing the server as connected while it does.
  const connecting = !recovering && connectionBusy && !(conn.active && auth.busy);
  const summary = recovering && !identity ? summarizeConnectionError(conn.error) : null;
  const isSshHostKey = summary?.kind === "ssh_host_key";
  const sshMismatch = isSshHostKey ? parseSshHostKeyMismatch(conn.error) : null;
  const canTrustIdentity = !!identity && !conn.active?.managed;
  const canTrustSshHostKey = Boolean(sshMismatch && conn.active && !conn.active.managed);
  const canEditAddress = !resume && !identity && recovering && !!conn.active && !conn.active.managed;
  const status = identity || isSshHostKey ? { Icon: TriangleAlert, label: uiMessage("ui-message-09eab8cc81ee"), strong: true }
    : summary ? { Icon: CircleAlert, label: uiMessage(summary.titleKey), strong: true }
    : connecting ? { Icon: LoaderCircle, label: t("login-connecting"), strong: false }
    : { Icon: Check, label: t("login-connected"), strong: false };
  // Trust failures belong to the server panel; sign-in failures to the form.
  const formError = auth.busy ? submittedError : (recovering || secondFactor ? "" : error) || conn.sessionError;
  const panelAction = "w-full";
  const spinner = <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />;

  const serverPanel = (
    <div className="min-w-0 space-y-2.5">
      {/* Name, address and status read as one block of text: one size and font, told apart by colour only. */}
      <div className="min-w-0 text-sm leading-6">
        {conn.active && <h2 id="login-server-name" className="truncate font-medium" title={conn.active.name}>{conn.active.name}</h2>}
        {conn.active && conn.endpoint && <p id="login-endpoint" className="truncate text-muted-foreground" title={conn.endpoint}>{conn.endpoint}</p>}
        <p id="login-connection-status" role="status" aria-live="polite" aria-atomic="true"
          className={cn("flex min-w-0 items-center gap-1.5", status.strong ? "text-foreground" : "text-muted-foreground")}>
          <status.Icon aria-hidden="true" className={cn("size-3.5 shrink-0", connecting && "animate-spin motion-reduce:animate-none")} />
          <span className="min-w-0 break-words">{status.label}</span>
        </p>
      </div>
      {identity && (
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
      )}
      {isSshHostKey && summary && (
        <FeedbackAlert tone="warning">
          <div className="space-y-2 whitespace-normal">
            <p className="font-semibold">{uiMessage(summary.titleKey)}</p>
            <p>{uiMessage(summary.hintKey)}</p>
            {sshMismatch && <details className="break-all text-sm">
              <summary className="cursor-pointer font-medium">{uiMessage("blueprint-detail-technical")}</summary>
              <div className="mt-2 space-y-1 font-mono text-xs">
                <p>{uiMessage("conn-ssh-expected-key", { value: sshMismatch.expected })}</p>
                <p>{uiMessage("conn-ssh-actual-key", { value: sshMismatch.actual })}</p>
              </div>
            </details>}
          </div>
        </FeedbackAlert>
      )}
      {recovering && !secondFactor && error && <ErrorAlert descriptionClassName="break-words leading-normal">{error}</ErrorAlert>}
      {(recovering || !resume) && <div className="flex flex-col gap-2 pt-1">
        {canTrustIdentity && <Button type="button" className={panelAction} disabled={busy || trustBusy} onClick={() => setTrustOpen(true)}>{uiMessage("ui-message-ddf01f56f42f")}</Button>}
        {canTrustSshHostKey && conn.active && sshMismatch && (
          <Button type="button" className={panelAction} disabled={busy || trustBusy} onClick={() => void trustSshHostKey()}>
            {trustBusy && spinner}
            {t("conn-ssh-trust-host-key")}
          </Button>
        )}
        {recovering && <Button type="button" variant={canTrustIdentity || canTrustSshHostKey ? "outline" : "default"} className={panelAction}
          disabled={busy || trustBusy} onClick={() => void retryConnection()}>
          {connectionBusy ? spinner : <RotateCw aria-hidden="true" />}
          {uiMessage("msg-retry")}
        </Button>}
        {!resume && <Button type="button" variant="outline" className={panelAction} disabled={auth.busy || trustBusy || secondFactor || (retryInPlace && conn.busy)} onClick={() => openPicker()}>
          <ChevronsUpDown aria-hidden="true" />
          {identity ? uiMessage("ui-message-9403bfa5c0bf") : t("conn-switch-server")}
        </Button>}
        {canEditAddress && <Button type="button" variant="outline" className={panelAction} disabled={busy || trustBusy || secondFactor} onClick={() => openPicker(conn.active)}>
          <Pencil aria-hidden="true" />
          {t("conn-edit-address")}
        </Button>}
      </div>}
    </div>
  );

  const secondFactorForm = (
    <form onSubmit={verifyCode} className="min-w-0 space-y-4">
      <h2 className="flex items-center gap-1.5 text-base font-semibold">{uiMessage("ui-message-7c00476e6d90")}<Hint id="ui-message-ee0b98132eca" /></h2>
      {error && <ErrorAlert className={auth.busy ? "invisible" : undefined}>{error}</ErrorAlert>}
      <div className="min-w-0 space-y-2">
        <Label htmlFor="login-factor-code">{codeKind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
        <Input id="login-factor-code" autoFocus autoComplete="one-time-code" inputMode={codeKind === "authenticator" ? "numeric" : "text"}
          value={code} onChange={e => setCode(e.target.value)} disabled={busy} maxLength={64} />
      </div>
      <div className="flex items-center gap-2"><Checkbox id="login-recovery-code" checked={codeKind === "recovery"} disabled={busy}
        onCheckedChange={checked => { setCodeKind(checked === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="login-recovery-code" className="max-sm:leading-snug">{uiMessage("ui-message-883b556c7c47")}</Label></div>
      <Button className="w-full" disabled={busy || !code.trim()}>{uiMessage("ui-message-7a970cb4533f")}</Button>
      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={async () => {
        auth.setBusy(true);
        try { await twoFactor.cancel(); } catch {}
        finally { setSecondFactor(false); setCode(""); setError(""); auth.setBusy(false); }
      }}>{uiMessage("ui-message-7526ebb7b96c")}</Button>
    </form>
  );

  const loginForm = (
    <div className="min-w-0 space-y-4">
      <form id="login-form" onSubmit={(event) => void onLogin(event)} aria-busy={auth.busy} className="space-y-4" noValidate>
        {formError && <ErrorAlert className={auth.busy ? "invisible" : undefined} descriptionClassName="break-words leading-normal">{formError}</ErrorAlert>}
        <Tabs value={method} onValueChange={(value) => { if (value === "password" || value === "ssh") setLoginMethod(value); }} className="min-w-0 gap-4">
          {sshAvailable && <div className="flex min-w-0 items-center gap-1.5">
            <TabsList className="min-w-0 flex-1">
              <TabsTrigger value="password" className="min-w-0 flex-1" disabled={auth.busy}>{t("login-password")}</TabsTrigger>
              <TabsTrigger value="ssh" className="min-w-0 flex-1" disabled={auth.busy}>{uiMessage("ui-message-911699c76d4a")}</TabsTrigger>
            </TabsList>
            <Hint id="ui-message-9babec3bc58d" />
          </div>}
          <div className="min-w-0 space-y-2">
            <Label htmlFor="login-identifier" className="h-auto whitespace-normal break-words leading-normal">{t("login-username-or-email")}</Label>
            <Input
              ref={identifierRef}
              id="login-identifier"
              name="username"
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
          {/* Both methods share one slot sized to the taller of them, so switching never moves the form. */}
          <div className="grid min-w-0 [&>*]:[grid-area:1/1]">
            <TabsContent value="password" forceMount className="min-w-0 space-y-2 data-[state=inactive]:invisible">
              <Label htmlFor="login-password" className="h-auto whitespace-normal break-words leading-normal">
                {t("login-password")}
                {" "}
                <span className="font-normal text-muted-foreground">{t("login-optional")}</span>
              </Label>
              <div className="relative">
                <Input
                  id="login-password"
                  name="password"
                  className="pr-12"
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
            </TabsContent>
            {sshAvailable && <TabsContent value="ssh" forceMount className="min-w-0 data-[state=inactive]:invisible">
              <AgentSelector id="ssh-login" value={sshSelection} onChange={setSshSelection} disabled={busy} autoLoad={method === "ssh"} compact />
            </TabsContent>}
          </div>
        </Tabs>
        {allowPersistent && <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Checkbox id="login-remember" checked={remember} onCheckedChange={(checked) => rememberDevice(checked === true)} disabled={busy} />
            <Label htmlFor="login-remember" className="max-sm:leading-snug">{uiMessage("ui-message-d9d4d44d70f8")}</Label>
          </div>
          {remember && <div className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
            {renamingDevice ? (
              <div className="space-y-2">
                <Label htmlFor="login-device-name">{uiMessage("ui-message-155106be1173")}</Label>
                <div className="flex gap-2">
                  <Input id="login-device-name" autoFocus className="min-w-0 flex-1" value={deviceLabel} maxLength={120} disabled={busy}
                    onChange={(e) => setDeviceLabel(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setRenamingDevice(false); } }} />
                  <Button type="button" variant="outline" disabled={busy} onClick={() => setRenamingDevice(false)}>{t("login-device-done")}</Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-muted-foreground">{t("login-recognized-as", { device: deviceLabel.trim() || defaultDeviceLabel() })}</span>
                <Button type="button" variant="link" className="h-auto shrink-0 p-0" disabled={busy} onClick={() => setRenamingDevice(true)}>{t("login-device-rename")}</Button>
              </div>
            )}
          </div>}
        </div>}
        <Button type="submit" className="w-full"
          disabled={auth.busy || !connectionReady || !!identity || (method === "ssh" && !sshSelection.fingerprint)}>
          {auth.busy && spinner}
          {auth.busy ? t("login-signing-in") : method === "ssh" ? uiMessage("ui-message-1199444ef0c7") : t("login-title")}
        </Button>
      </form>
      {!resume && <>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
          {t("login-new-here")}
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
        </div>
        <Button type="button" variant="outline" className="w-full" disabled={busy || !connectionReady} onClick={() => nav("/register")}>
          {t("login-create-account")}
        </Button>
      </>}
    </div>
  );

  return (<>
    <AuthFrame>
      <Card className="w-full min-w-0 gap-5 overflow-hidden py-5 sm:gap-6 sm:py-6">
        <CardHeader className="min-w-0 shrink-0 gap-0 px-4 sm:px-6">
          {brand}
          <CardTitle className="mt-3 flex items-center gap-1.5 break-words text-2xl leading-tight">{t("login-welcome")}<Hint id="login-description" /></CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t("login-lede")}</p>
        </CardHeader>
        <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-4 sm:px-6 md:gap-6 md:overflow-hidden">
          {resume?.notice && <div className="min-w-0 shrink-0">{resume.notice}</div>}
          <div className="grid min-w-0 gap-5 md:min-h-0 md:flex-1 md:grid-cols-2 md:grid-rows-[minmax(0,1fr)] md:gap-6">
            {/* Each column scrolls on its own if it ever outgrows the card; the padding keeps focus rings unclipped. */}
            <div className={cn("min-w-0 md:-m-1 md:overflow-y-auto md:p-1", editorInPanel && "md:col-span-2")}>
              <section aria-labelledby={conn.active && !pickerInPanel ? "login-server-name" : undefined} className="min-w-0 rounded-lg bg-muted p-3.5 sm:p-4">
                {pickerInPanel ? (
                  <ServerPicker
                    activeId={conn.active?.id}
                    initialEditing={editingServer}
                    onBack={closePicker}
                    onSelectServer={handleSelectServer}
                    externalError={pickerError}
                    onEditingChange={setPickerEditing}
                  />
                ) : serverPanel}
              </section>
            </div>
            {/* On a phone the picker takes the whole card; the form comes back once a server is chosen. */}
            {!editorInPanel && <div className={cn("min-w-0 md:-m-1 md:overflow-y-auto md:p-1", pickerInPanel && "max-md:hidden")}>
              {secondFactor ? secondFactorForm : loginForm}
            </div>}
          </div>
        </CardContent>
      </Card>
    </AuthFrame>
    {resume && <div ref={lockPortal} />}
    <DialogPortalContainer.Provider value={lockPortal.current ?? undefined}>
      {confirmTrust}
      {resume && <InteractionDialog request={lockDialog.interaction} onChoose={lockDialog.settleInteraction} />}
    </DialogPortalContainer.Provider>
  </>);
}
