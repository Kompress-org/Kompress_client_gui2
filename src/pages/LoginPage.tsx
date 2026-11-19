import { translate as uiMessage } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/features/ssh_auth/AgentSelector";
import { sshAuth } from "@/features/ssh_auth/api";
import { translate as tr, translateError } from "@/i18n";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, type AuthSession } from "@/api/tauri";
import { connectionsApi } from "@/features/connection_management/api";
import { openSavedConnection } from "@/features/connection_management/workflow";
import { twoFactor, type CodeKind } from "@/features/two_factor/api";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTranslation } from "@/i18n";
import { Check, CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { RefreshButton } from "@/components/layout/RefreshButton";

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
  const [username, setUsername] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("Desktop");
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
  const identifierRef = useRef<HTMLInputElement>(null);
  const requestInFlight = useRef(false);
  const signedIn = () => resume ? !resume.active() : useAuth.getState().authenticated;
  const connectionBusy = conn.busy || conn.status === "connecting";
  const connectionReady = conn.status === "ready" && !connectionBusy;
  const busy = auth.busy || connectionBusy;
  const requestedReturnTo = (location.state as { returnTo?: unknown } | null)?.returnTo;
  const returnTo = typeof requestedReturnTo === "string" && requestedReturnTo.startsWith("/") && !requestedReturnTo.startsWith("//")
    && requestedReturnTo !== "/login" && requestedReturnTo !== "/register"
    ? requestedReturnTo
    : "/home";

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

  useEffect(() => {
    const id = conn.active?.id;
    if ((!id && conn.status !== "error") || conn.busy || conn.identityChange || secondFactor) return;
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
    void check();
    const interval = window.setInterval(() => void check(), 15_000);
    const focus = () => { void check(); };
    window.addEventListener("focus", focus);
    return () => { active = false; window.clearInterval(interval); window.removeEventListener("focus", focus); };
  }, [conn.active?.id, conn.status, conn.busy, conn.identityChange, secondFactor]);

  function rememberDevice(checked: boolean) {
    setRemember(checked);
    try { localStorage.setItem(`security:remember:${conn.endpoint}:${username.trim()}`, checked ? "yes" : "no"); } catch {}
  }

  async function onLogin(e: React.FormEvent, method: "password" | "ssh" = "password") {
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
        choose: () => nav("/connections"),
        formatError: translateError,
      });
      if (signedIn() || useConnection.getState().status !== "ready") return;
      const policy = await twoFactor.settings();
      setAllowPersistent(policy.allow_persistent_sign_in);
      const res = method === "ssh"
        ? await sshAuth.login(username.trim(), sshSelection.fingerprint, sshSelection.agent, remember && policy.allow_persistent_sign_in, deviceLabel)
        : await api.login(username.trim(), password || "", remember && policy.allow_persistent_sign_in, deviceLabel);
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
        const snap: any = await api.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      const names = res.requires_security_setup ? [] : await api.listProfiles().catch(() => [] as string[]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      try { useWorkspace.getState().setProfiles(names as any); } catch {}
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
        choose: () => conn.setStatus("choose", uiMessage("ui-message-c72d5e6bc1fc")),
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
        choose: () => nav("/connections"),
        formatError: translateError,
      });
    } catch (failure) { setError(translateError(failure)); }
    finally { setTrustBusy(false); requestInFlight.current = false; }
  }

  const connectionLabel = connectionBusy ? uiMessage("ui-message-7cb17add5d4c")
    : connectionReady ? uiMessage("ui-message-e2a524866d33")
    : conn.identityChange ? uiMessage("ui-message-09eab8cc81ee")
    : conn.error ? uiMessage("ui-message-b0f398a57ea3") : uiMessage("ui-message-89d099e88aef");

  if (secondFactor) return <div className="mx-auto max-w-md p-6">
    <Card><CardHeader><CardTitle>{uiMessage("ui-message-7c00476e6d90")}</CardTitle><CardDescription>{uiMessage("ui-message-ee0b98132eca")}</CardDescription></CardHeader>
      <CardContent><form onSubmit={verifyCode} className="space-y-4">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Label htmlFor="login-factor-code">{codeKind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
        <Input id="login-factor-code" autoFocus autoComplete="one-time-code" inputMode={codeKind === "authenticator" ? "numeric" : "text"}
          value={code} onChange={e => setCode(e.target.value)} disabled={busy} maxLength={64} />
        <div className="flex items-center gap-2"><Checkbox id="login-recovery-code" checked={codeKind === "recovery"} disabled={busy}
          onCheckedChange={checked => { setCodeKind(checked === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="login-recovery-code">{uiMessage("ui-message-883b556c7c47")}</Label></div>
        <div className="flex gap-2"><Button disabled={busy || !code.trim()}>{uiMessage("ui-message-7a970cb4533f")}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={async () => {
            auth.setBusy(true);
            try { await twoFactor.cancel(); } catch {}
            finally { setSecondFactor(false); setCode(""); setError(""); auth.setBusy(false); }
          }}>{uiMessage("ui-message-7526ebb7b96c")}</Button></div>
      </form></CardContent>
    </Card>
  </div>;

  return (<>
    <div className="h-dvh min-w-0 overflow-y-auto bg-muted">
      <div className="mx-auto flex min-h-full w-full max-w-4xl items-start p-4 sm:p-6">
        <Card className="w-full min-w-0 gap-6 py-6">
          <CardHeader className="min-w-0 gap-2 px-6">
            <div className="break-words text-sm font-medium text-muted-foreground">{tr("gui-komp-ac")}</div>
            <CardTitle className="break-words text-2xl leading-tight">{t("login-welcome")}</CardTitle>
            <CardDescription className="break-words">{t("login-description")}</CardDescription>
          </CardHeader>
          <CardContent className="grid min-w-0 items-start gap-6 px-6 md:grid-cols-2">
            <section aria-labelledby="login-connection-heading" className="min-w-0 space-y-4 rounded-lg border bg-muted p-4">
              <div className="space-y-2">
                <h2 id="login-connection-heading" className="text-sm font-semibold">{conn.active?.name ?? (connectionBusy ? uiMessage("ui-message-0283708306f6") : uiMessage("ui-message-89d099e88aef"))}</h2>
                {connectionLabel && <div id="login-connection-status" role="status" aria-live="polite" aria-atomic="true">
                  <Badge variant="outline" className={`h-auto min-h-7 max-w-full gap-1.5 whitespace-normal ${connectionReady ? "border-success-text text-success-text" : ""}`}>
                    {!connectionBusy && (connectionReady ? <Check aria-hidden="true" className="size-3.5 shrink-0" />
                      : <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />)}
                    {connectionLabel}
                  </Badge>
                </div>}
              </div>
              {conn.endpoint && <p id="login-endpoint" className="break-all text-sm text-muted-foreground">{conn.endpoint}</p>}
              {conn.identityChange &&
                <FeedbackAlert tone="warning">
                  <div className="space-y-2">
                    <p className="font-semibold">{uiMessage("ui-message-9c3a72a99dab")}</p>
                    <p>{uiMessage("connection-identity-changed", { endpoint: conn.identityChange.endpoint })}</p>
                    {conn.active?.managed && <p>{uiMessage("ui-message-f2eabda076f4")}</p>}
                  </div>
                </FeedbackAlert>
              }
              <form id="login-connection-form" onSubmit={(event) => { event.preventDefault(); void retryConnection(); }} className="flex flex-wrap gap-2">
                <RefreshButton type="submit" onRefresh={retryConnection} loading={connectionBusy} disabled={auth.busy || trustBusy} label={uiMessage("ui-message-eccee4ef9458")} />
                {conn.identityChange && !conn.active?.managed && <Button type="button" disabled={busy || trustBusy} onClick={() => setTrustOpen(true)}>{uiMessage("ui-message-bb9ae67ae5de")}</Button>}
                {!resume && <Button type="button" variant="outline" disabled={busy || trustBusy} onClick={() => nav("/connections")}>{conn.identityChange ? uiMessage("ui-message-9403bfa5c0bf") : uiMessage("ui-message-b7ee1dabf9b9")}</Button>}
              </form>
              {!conn.identityChange && conn.error && <ErrorAlert descriptionClassName="max-h-32 overflow-y-auto break-words leading-normal">{conn.error}</ErrorAlert>}
            </section>

            <div className="min-w-0 space-y-4">
              {resume?.notice}
              <form id="login-form" onSubmit={(event) => void onLogin(event, loginMethod)} aria-busy={auth.busy} className="space-y-4" noValidate>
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
                    autoFocus
                  />
                  {identifierError && <p id="login-identifier-error" role="alert" className="text-sm text-destructive-text">{t("login-error-identifier-required")}</p>}
                </div>
                <Tabs value={loginMethod} onValueChange={(value) => { if (value === "password" || value === "ssh") setLoginMethod(value); }} className="min-w-0 gap-4">
                  <TabsList className="w-full">
                    <TabsTrigger value="password" className="min-w-0 flex-1">{t("login-password")}</TabsTrigger>
                    <TabsTrigger value="ssh" className="min-w-0 flex-1">{uiMessage("ui-message-2cd99229deff")}</TabsTrigger>
                  </TabsList>
                  <TabsContent value="password" forceMount hidden={loginMethod !== "password"} className="min-w-0 space-y-2">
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
                  <TabsContent value="ssh" forceMount hidden={loginMethod !== "ssh"} className="min-w-0 space-y-3">
                    <p className="text-sm text-muted-foreground">{uiMessage("ui-message-9babec3bc58d")}</p>
                    <AgentSelector id="ssh-login" value={sshSelection} onChange={setSshSelection} disabled={busy} />
                  </TabsContent>
                </Tabs>
                <div className="space-y-2">
                  <Label htmlFor="login-device-name">{uiMessage("ui-message-155106be1173")}</Label>
                  <Input id="login-device-name" value={deviceLabel} maxLength={120} onChange={(e) => setDeviceLabel(e.target.value)} disabled={busy} />
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox id="login-remember" checked={remember && allowPersistent} onCheckedChange={(checked) => rememberDevice(checked === true)} disabled={busy || !allowPersistent} />
                  <Label htmlFor="login-remember">{uiMessage("ui-message-d9d4d44d70f8")}</Label>
                </div>
                <Button type="submit" className="h-auto min-h-11 w-full whitespace-normal py-2 text-center" disabled={auth.busy || conn.busy || !!conn.identityChange || (loginMethod === "ssh" && !sshSelection.fingerprint)}>
                  {auth.busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
                  {auth.busy ? t("login-signing-in") : loginMethod === "ssh" ? uiMessage("ui-message-1199444ef0c7") : t("login-title")}
                </Button>
              </form>

              {!resume && <><Separator />
              <div className="space-y-2">
                <p className="break-words text-center text-sm leading-normal text-muted-foreground">{t("login-no-account")}</p>
                <Button
                  type="button"
                  className="h-auto min-h-11 w-full whitespace-normal py-2 text-center"
                  variant="outline"
                  disabled={busy || !connectionReady}
                  onClick={() => nav("/register")}
                >
                  {t("login-create-account")}
                </Button>
              </div></>}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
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
  </>);
}
