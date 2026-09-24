import { AgentSelector, type KeySelection } from "@/features/ssh_auth/AgentSelector";
import { sshAuth } from "@/features/ssh_auth/api";
import { translate as tr, translateError } from "@/i18n";
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, type AuthSession } from "@/api/tauri";
import { twoFactor, type CodeKind } from "@/features/two_factor/api";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Separator } from "@/components/ui/separator";
import { useTranslation } from "@/i18n";
import { Check, CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { RefreshButton } from "@/components/layout/RefreshButton";

export default function LoginPage() {
  const nav = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const conn = useConnection();
  const { t } = useTranslation();
  const [sshSelection, setSshSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [username, setUsername] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("Desktop");
  const [remember, setRemember] = useState(false);
  const [password, setPassword] = useState("");
  const [secondFactor, setSecondFactor] = useState(false);
  const [code, setCode] = useState("");
  const [codeKind, setCodeKind] = useState<CodeKind>("authenticator");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [endpointDraft, setEndpointDraft] = useState<string | null>(null);
  const [identifierError, setIdentifierError] = useState(false);
  const [endpointError, setEndpointError] = useState("");
  const identifierRef = useRef<HTMLInputElement>(null);
  const endpointRef = useRef<HTMLInputElement>(null);
  const requestInFlight = useRef(false);
  const endpoint = endpointDraft ?? conn.endpoint;
  const connectionBusy = conn.busy || conn.status === "connecting";
  const endpointChanged = endpoint.trim() !== conn.endpoint;
  const connectionReady = conn.status === "ready" && !endpointChanged && !connectionBusy;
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

  function rememberDevice(checked: boolean) {
    setRemember(checked);
    try { localStorage.setItem(`security:remember:${conn.endpoint}:${username.trim()}`, checked ? "yes" : "no"); } catch {}
  }

  useEffect(() => {
    if (endpointError) endpointRef.current?.focus();
  }, [endpointError]);

  async function onLogin(e: React.FormEvent, method: "password" | "ssh" = "password") {
    e.preventDefault();
    if (requestInFlight.current || busy || !connectionReady) return;
    if (!username.trim()) {
      setIdentifierError(true);
      identifierRef.current?.focus();
      return;
    }
    requestInFlight.current = true;
    setIdentifierError(false);
    auth.setBusy(true); setError("");
    try {
      const res = method === "ssh"
        ? await sshAuth.login(username.trim(), sshSelection.fingerprint, sshSelection.agent, remember, deviceLabel)
        : await api.login(username.trim(), password || "", remember, deviceLabel);
      setPassword("");
      if (res.kind === "second_factor") { setSecondFactor(true); setCode(""); return; }
      await finishLogin(res.session);
    } catch (err: any) {
      setError(translateError(err));
    } finally { auth.setBusy(false); requestInFlight.current = false; }
  }

  async function finishLogin(res: AuthSession) {
      useWorkspace.getState().resumeRecordBuffers(res.server_id, res.user_id);
      auth.setUser(res.username, res.role, res.timezone, res.phone_country, res.server_id, res.user_id);
      auth.setPermissions([]);
      try {
        const snap: any = await api.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      const names = await api.listProfiles().catch(() => [] as string[]);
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
    if (!endpoint.trim()) {
      setEndpointError(t("login-endpoint-required"));
      endpointRef.current?.focus();
      return;
    }
    requestInFlight.current = true;
    conn.setBusy(true);
    conn.setStatus("connecting");
    setEndpointError("");
    setError("");
    try {
      try {
        const nextEndpoint = await api.setEndpoint(endpoint.trim());
        conn.setEndpoint(nextEndpoint);
        setEndpointDraft(null);
        await api.testConnection(nextEndpoint);
        conn.setStatus("ready");
      } catch (err: unknown) {
        conn.setStatus("error", translateError(err));
        return;
      }
      try {
        const session = await api.restoreSession();
        if (session) {
          const snapshot: any = await api.getAuthorization();
          const permissions: { object: string; action: string }[] = Array.isArray(snapshot?.permissions) ? snapshot.permissions : [];
          const profiles = await api.listProfiles().catch(() => [] as string[]);
          useWorkspace.getState().resumeRecordBuffers(session.server_id, session.user_id);
          auth.setUser(session.username, session.role, session.timezone, session.phone_country, session.server_id, session.user_id);
          auth.setPermissions(permissions);
          useWorkspace.getState().setProfiles(profiles);
          auth.setAuthenticated(true);
          nav(returnTo, { replace: true });
        }
      } catch {
        setError(t("login-session-failed"));
      }
    } finally { conn.setBusy(false); requestInFlight.current = false; }
  }

  const connectionLabel = connectionBusy ? t("login-connecting")
    : connectionReady ? t("login-connected")
    : conn.error ? null
    : endpointChanged ? t("login-connection-changed") : t("login-server-unreachable");

  if (secondFactor) return <div className="mx-auto max-w-md p-6">
    <Card><CardHeader><CardTitle>Verify sign-in</CardTitle><CardDescription>Enter a code from your authenticator app, or use a recovery code.</CardDescription></CardHeader>
      <CardContent><form onSubmit={verifyCode} className="space-y-4">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Label htmlFor="login-factor-code">{codeKind === "recovery" ? "Recovery code" : "Authenticator code"}</Label>
        <Input id="login-factor-code" autoFocus autoComplete="one-time-code" inputMode={codeKind === "authenticator" ? "numeric" : "text"}
          value={code} onChange={e => setCode(e.target.value)} disabled={busy} maxLength={64} />
        <div className="flex items-center gap-2"><Checkbox id="login-recovery-code" checked={codeKind === "recovery"} disabled={busy}
          onCheckedChange={checked => { setCodeKind(checked === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="login-recovery-code">Use a recovery code</Label></div>
        <div className="flex gap-2"><Button disabled={busy || !code.trim()}>Verify and sign in</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={async () => {
            auth.setBusy(true);
            try { await twoFactor.cancel(); } catch {}
            finally { setSecondFactor(false); setCode(""); setError(""); auth.setBusy(false); }
          }}>Back to sign-in</Button></div>
      </form></CardContent>
    </Card>
  </div>;

  return (
    <div className="h-dvh min-w-0 overflow-y-auto bg-muted">
      <div className="mx-auto flex min-h-full w-full max-w-4xl items-center p-4 sm:p-6">
        <Card className="my-auto w-full min-w-0 gap-6 py-6">
          <CardHeader className="min-w-0 gap-2 px-6">
            <div className="break-words text-sm font-medium text-muted-foreground">{tr("gui-komp-ac")}</div>
            <CardTitle className="break-words text-2xl leading-tight">{t("login-welcome")}</CardTitle>
            <CardDescription className="break-words">{t("login-description")}</CardDescription>
          </CardHeader>
          <CardContent className="grid min-w-0 items-start gap-6 px-6 md:grid-cols-2">
            <section aria-labelledby="login-connection-heading" className="min-w-0 space-y-4 rounded-lg border bg-muted/50 p-4">
              <div className="space-y-2">
                <Link to="/connections" className="underline">Saved connections and devices</Link>
                <h2 id="login-connection-heading" className="text-sm font-semibold">{t("login-backend")}</h2>
                {connectionLabel && <div id="login-connection-status" role="status" aria-live="polite" aria-atomic="true">
                  <Badge variant="outline" className={`h-auto min-h-7 max-w-full gap-1.5 whitespace-normal ${connectionReady ? "border-success/30 text-success-text" : ""}`}>
                    {!connectionBusy && (connectionReady ? <Check aria-hidden="true" className="size-3.5 shrink-0" />
                      : <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />)}
                    {connectionLabel}
                  </Badge>
                </div>}
              </div>
              <form id="login-connection-form" onSubmit={(event) => { event.preventDefault(); void retryConnection(); }} className="space-y-3" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="login-endpoint">{tr("gui-grpc-endpoint")}</Label>
                  <div className="flex min-w-0 items-center gap-2">
                    <Input
                      ref={endpointRef}
                      id="login-endpoint"
                      value={endpoint}
                      onChange={(e) => { setEndpointDraft(e.target.value); setEndpointError(""); }}
                      placeholder={tr("gui-grpc-endpoint")}
                      disabled={busy}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="min-h-11"
                      aria-invalid={!!endpointError}
                      aria-describedby={endpointError ? "login-endpoint-error" : undefined}
                    />
                    <RefreshButton
                      type="submit"
                      onRefresh={retryConnection}
                      loading={connectionBusy}
                      disabled={auth.busy}
                      label={t("common-refresh")}
                    />
                  </div>
                </div>
                {endpointError && <p id="login-endpoint-error" role="alert" className="text-sm text-destructive">{endpointError}</p>}
              </form>
              {conn.error && <ErrorAlert descriptionClassName="max-h-32 overflow-y-auto break-words leading-normal">{conn.error}</ErrorAlert>}
            </section>

            <div className="min-w-0 space-y-4">
              <form id="login-form" onSubmit={onLogin} aria-busy={auth.busy} className="space-y-4" noValidate>
                {error && <ErrorAlert descriptionClassName="break-words leading-normal">{error}</ErrorAlert>}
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
                  {identifierError && <p id="login-identifier-error" role="alert" className="text-sm text-destructive">{t("login-error-identifier-required")}</p>}
                </div>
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
                <div className="space-y-2">
                  <Label htmlFor="login-device-name">Device name</Label>
                  <Input id="login-device-name" value={deviceLabel} maxLength={120} onChange={(e) => setDeviceLabel(e.target.value)} disabled={busy} />
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox id="login-remember" checked={remember} onCheckedChange={(checked) => rememberDevice(checked === true)} disabled={busy} />
                  <Label htmlFor="login-remember">Remember authenticator verification on this personal device</Label>
                </div>
                <Button type="submit" className="h-auto min-h-11 w-full whitespace-normal py-2 text-center" disabled={busy || !connectionReady}>
                  {auth.busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
                  {auth.busy ? t("login-signing-in") : t("login-title")}
                </Button>
              </form>

              <details className="space-y-3 rounded border p-3">
                <summary>Sign in with an SSH agent</summary>
                <p className="text-sm">Choose a key previously registered to your account. Enter your username above.</p>
                <AgentSelector id="ssh-login" value={sshSelection} onChange={setSshSelection} disabled={busy} />
                <Button type="button" disabled={busy || !connectionReady || !sshSelection.fingerprint}
                  onClick={(e) => void onLogin(e, "ssh")}>Sign in with selected key</Button>
              </details>

              <Separator />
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
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
