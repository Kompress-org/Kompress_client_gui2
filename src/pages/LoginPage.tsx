import { translate as tr, translateError } from "@/i18n";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth, useConnection } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { useTranslation } from "@/i18n";

export default function LoginPage() {
  const nav = useNavigate();
  const auth = useAuth();
  const conn = useConnection();
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [endpoint, setEndpoint] = useState(conn.endpoint);

  useEffect(() => { api.getEndpoint().then(setEndpoint).catch(() => {}); }, []);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) { setError(t("login-error-identifier-required")); return; }
    auth.setBusy(true); setError("");
    try {
      const res = await api.login(username.trim(), password || "");
      auth.setAuthenticated(true);
      auth.setUser(res.username, res.role, res.timezone, res.phone_country);
      try {
        const snap: any = await api.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      const names = await api.listProfiles().catch(() => [] as string[]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      try { (await import("@/stores/app")).useWorkspace.getState().setProfiles(names as any); } catch {}
      nav("/home");
    } catch (err: any) {
      setError(translateError(err));
    } finally { auth.setBusy(false); }
  }

  async function retryConnection() {
    conn.setBusy(true);
    try {
      await api.setEndpoint(endpoint);
      const s = await api.testConnection(endpoint);
      conn.setStatus("ready"); conn.setEndpoint(endpoint);
      setError("");
    } catch (err: any) {
      conn.setStatus("error", translateError(err)); setError(translateError(err));
    } finally { conn.setBusy(false); }
  }

  return (
    <div className="flex min-h-dvh min-w-0 items-start justify-center overflow-y-auto bg-muted/40 p-3 sm:p-6">
      <div className="flex min-w-0 w-full max-w-5xl gap-6">
        <Card className="hidden w-[42%] flex-col justify-between bg-sidebar text-sidebar-foreground md:flex">
          <CardHeader className="space-y-4 pt-10">
            <div className="text-3xl font-bold tracking-tight">{tr("gui-komp-ac")}</div>
            <CardTitle className="text-2xl leading-tight">{t("login-hero-title")}</CardTitle>
            <CardDescription className="text-sidebar-foreground/70">{t("login-hero-description")}</CardDescription>
          </CardHeader>
          <CardContent className="pb-10"><div className="text-xs opacity-60">{tr("gui-theme-shadcn")}</div></CardContent>
        </Card>

        <Card className="min-w-0 flex-1">
          <CardHeader>
            <CardTitle className="text-2xl">{t("login-welcome")}</CardTitle>
            <CardDescription>{t("login-description")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-1 rounded-full bg-primary" />

            {conn.status !== "ready" && (
              <div className="rounded-lg bg-amber-500/10 p-3 space-y-2 border">
                <div className="text-sm font-semibold">{t("login-backend")}</div>
                <div className="text-xs text-muted-foreground">{conn.status === "connecting" ? t("login-connecting-server") : t("login-server-unreachable")}</div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder={tr("gui-grpc-endpoint")} disabled={conn.busy} className="min-w-0" />
                  <Button onClick={retryConnection} disabled={conn.busy} variant="secondary">{conn.busy ? t("login-connecting") : t("common-retry")}</Button>
                </div>
                {conn.error && <div className="break-all text-xs text-destructive">{conn.error}</div>}
              </div>
            )}

            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

            <form onSubmit={onLogin} className="space-y-4">
              <div className="space-y-2">
                <Label>{t("login-username-or-email")}</Label>
                <Input placeholder={tr("gui-you-example-com")} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
              </div>
              <div className="space-y-2">
                <Label>{t("login-password")} <span className="text-muted-foreground font-normal">{t("login-optional")}</span></Label>
                <Input type="password" placeholder={t("login-password-placeholder")} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={auth.busy}>{auth.busy ? t("login-signing-in") : t("login-title")}</Button>
                <Button type="button" variant="outline" disabled={auth.busy} onClick={() => nav("/register")}>{t("login-create-account")}</Button>
              </div>
            </form>

            <Separator />
            <div className="break-all text-xs text-muted-foreground">{t("login-server", { endpoint: conn.endpoint, status: conn.status })}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
