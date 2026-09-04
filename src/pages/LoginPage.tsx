import { translate as tr, translateError } from "@/i18n";
import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { useTranslation } from "@/i18n";

export default function LoginPage() {
  const nav = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const conn = useConnection();
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [endpoint, setEndpoint] = useState(conn.endpoint);
  const requestedReturnTo = (location.state as { returnTo?: unknown } | null)?.returnTo;
  const returnTo = typeof requestedReturnTo === "string" && requestedReturnTo.startsWith("/") && !requestedReturnTo.startsWith("//")
    && requestedReturnTo !== "/login" && requestedReturnTo !== "/register"
    ? requestedReturnTo
    : "/home";

  useEffect(() => { api.getEndpoint().then(setEndpoint).catch(() => {}); }, []);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) { setError(t("login-error-identifier-required")); return; }
    auth.setBusy(true); setError("");
    try {
      const res = await api.login(username.trim(), password || "");
      useWorkspace.getState().resumeRecordBuffers(res.server_id, res.username);
      auth.setAuthenticated(true);
      auth.setUser(res.username, res.role, res.timezone, res.phone_country, res.server_id);
      try {
        const snap: any = await api.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      const names = await api.listProfiles().catch(() => [] as string[]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      try { (await import("@/stores/app")).useWorkspace.getState().setProfiles(names as any); } catch {}
      nav(returnTo, { replace: true });
    } catch (err: any) {
      setError(translateError(err));
    } finally { auth.setBusy(false); }
  }

  async function retryConnection() {
    conn.setBusy(true);
    try {
      await api.setEndpoint(endpoint);
      await api.testConnection(endpoint);
      conn.setStatus("ready"); conn.setEndpoint(endpoint);
      setError("");
      const session = await api.restoreSession();
      if (session) {
        useWorkspace.getState().resumeRecordBuffers(session.server_id, session.username);
        auth.setAuthenticated(true);
        auth.setUser(session.username, session.role, session.timezone, session.phone_country, session.server_id);
        const snapshot: any = await api.getAuthorization();
        const permissions: { object: string; action: string }[] = Array.isArray(snapshot?.permissions) ? snapshot.permissions : [];
        auth.setPermissions(permissions);
        const profiles = await api.listProfiles().catch(() => [] as string[]);
        useWorkspace.getState().setProfiles(profiles);
        nav(returnTo, { replace: true });
      }
    } catch (err: any) {
      conn.setStatus("error", translateError(err)); setError(translateError(err));
    } finally { conn.setBusy(false); }
  }

  return (
    <div className="h-dvh min-w-0 overflow-y-auto bg-muted/30">
      <div className="mx-auto flex min-h-full w-full max-w-[1120px] items-center p-[10px]">
        <Card className="my-auto w-full min-w-0 gap-[16px] py-[16px]">
          <CardHeader className="min-w-0 gap-[4px] px-[24px]">
            <div className="break-words text-sm font-medium text-muted-foreground">{tr("gui-komp-ac")}</div>
            <CardTitle className="break-words text-2xl leading-tight">{t("login-welcome")}</CardTitle>
            <CardDescription className="break-words">{t("login-description")}</CardDescription>
          </CardHeader>
          <CardContent
            className={`min-w-0 px-[24px] ${conn.status !== "ready" ? "grid gap-[20px] lg:grid-cols-2 lg:items-start" : "mx-auto w-full max-w-[620px]"}`}
          >
            {conn.status !== "ready" && (
              <div className="min-w-0 space-y-[12px] rounded-lg border bg-muted/40 p-[16px]">
                <div className="space-y-[4px]">
                  <div className="break-words text-sm font-semibold leading-normal">{t("login-backend")}</div>
                  <div className="break-words text-sm leading-normal text-muted-foreground">
                    {conn.status === "connecting" ? t("login-connecting-server") : t("login-server-unreachable")}
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-[8px] sm:flex-row sm:items-start">
                  <Input
                    aria-label={tr("gui-grpc-endpoint")}
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    placeholder={tr("gui-grpc-endpoint")}
                    disabled={conn.busy}
                    className="h-auto min-h-[44px] min-w-0 py-[6px]"
                  />
                  <Button
                    onClick={retryConnection}
                    disabled={conn.busy}
                    variant="secondary"
                    className="h-auto min-h-[44px] whitespace-normal py-[6px] text-center"
                  >
                    {conn.busy ? t("login-connecting") : t("common-retry")}
                  </Button>
                </div>
                {conn.error && (
                  <div
                    role="alert"
                    className="break-all rounded-md border border-destructive/40 bg-destructive-surface px-3 py-2 text-sm leading-normal text-destructive-surface-foreground"
                  >
                    {conn.error}
                  </div>
                )}
                <div className="break-all text-xs leading-normal text-muted-foreground">
                  {t("login-server", { endpoint: conn.endpoint, status: conn.status })}
                </div>
              </div>
            )}

            <div className="min-w-0 space-y-[14px]">
              {error && error !== conn.error && (
                <Alert variant="destructive">
                  <AlertDescription className="break-words leading-normal">{error}</AlertDescription>
                </Alert>
              )}

              <form onSubmit={onLogin} className="space-y-[14px]">
                <div className="min-w-0 space-y-[4px]">
                  <Label
                    htmlFor="login-identifier"
                    className="h-auto whitespace-normal break-words leading-normal"
                  >
                    {t("login-username-or-email")}
                  </Label>
                  <Input
                    id="login-identifier"
                    className="h-auto min-h-[44px] py-[6px]"
                    placeholder={tr("gui-you-example-com")}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoFocus
                  />
                </div>
                <div className="min-w-0 space-y-[4px]">
                  <Label
                    htmlFor="login-password"
                    className="h-auto whitespace-normal break-words leading-normal"
                  >
                    {t("login-password")}
                    {" "}
                    <span className="font-normal text-muted-foreground">{t("login-optional")}</span>
                  </Label>
                  <Input
                    id="login-password"
                    className="h-auto min-h-[44px] py-[6px]"
                    type="password"
                    placeholder={t("login-password-placeholder")}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </div>
                <Button
                  type="submit"
                  className="h-auto min-h-[44px] w-full whitespace-normal py-[6px] text-center"
                  disabled={auth.busy}
                >
                  {auth.busy ? t("login-signing-in") : t("login-title")}
                </Button>
              </form>

              <Separator />
              <div className="space-y-[8px]">
                <p className="break-words text-center text-sm leading-normal text-muted-foreground">
                  {t("login-no-account")}
                </p>
                <Button
                  type="button"
                  className="h-auto min-h-[44px] w-full whitespace-normal py-[6px] text-center"
                  variant="outline"
                  disabled={auth.busy}
                  onClick={() => nav("/register")}
                >
                  {t("login-create-account")}
                </Button>
              </div>
              {conn.status === "ready" && (
                <div className="break-all text-center text-xs leading-normal text-muted-foreground">
                  {t("login-server", { endpoint: conn.endpoint, status: conn.status })}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
