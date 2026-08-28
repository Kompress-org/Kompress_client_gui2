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

export default function LoginPage() {
  const nav = useNavigate();
  const auth = useAuth();
  const conn = useConnection();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [endpoint, setEndpoint] = useState(conn.endpoint);

  useEffect(() => { api.getEndpoint().then(setEndpoint).catch(() => {}); }, []);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) { setError("Username is required"); return; }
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
      setError(String(err?.message ?? err));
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
      conn.setStatus("error", String(err)); setError(String(err));
    } finally { conn.setBusy(false); }
  }

  return (
    <div className="flex min-h-dvh min-w-0 items-start justify-center overflow-y-auto bg-muted/40 p-3 sm:p-6">
      <div className="flex min-w-0 w-full max-w-5xl gap-6">
        <Card className="hidden w-[42%] flex-col justify-between bg-sidebar text-sidebar-foreground md:flex">
          <CardHeader className="space-y-4 pt-10">
            <div className="text-3xl font-bold tracking-tight">komp_ac</div>
            <CardTitle className="text-2xl leading-tight">A calm workspace for real-world data.</CardTitle>
            <CardDescription className="text-sidebar-foreground/70">Connect to your backend, choose a workspace, and get work done without the command line.</CardDescription>
          </CardHeader>
          <CardContent className="pb-10"><div className="text-xs opacity-60">Theme · shadcn</div></CardContent>
        </Card>

        <Card className="min-w-0 flex-1">
          <CardHeader>
            <CardTitle className="text-2xl">Welcome back</CardTitle>
            <CardDescription>Sign in to your komp_ac workspace.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-1 rounded-full bg-primary" />

            {conn.status !== "ready" && (
              <div className="rounded-lg bg-amber-500/10 p-3 space-y-2 border">
                <div className="text-sm font-semibold">Backend connection</div>
                <div className="text-xs text-muted-foreground">{conn.status === "connecting" ? "Connecting to your server…" : "The server is not reachable yet."}</div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="gRPC endpoint" disabled={conn.busy} className="min-w-0" />
                  <Button onClick={retryConnection} disabled={conn.busy} variant="secondary">{conn.busy ? "Connecting…" : "Retry"}</Button>
                </div>
                {conn.error && <div className="break-all text-xs text-destructive">{conn.error}</div>}
              </div>
            )}

            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

            <form onSubmit={onLogin} className="space-y-4">
              <div className="space-y-2">
                <Label>Username or email</Label>
                <Input placeholder="you@example.com" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
              </div>
              <div className="space-y-2">
                <Label>Password <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input type="password" placeholder="Your password (optional)" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={auth.busy}>{auth.busy ? "Signing in…" : "Sign in"}</Button>
                <Button type="button" variant="outline" disabled={auth.busy} onClick={() => nav("/register")}>Create account</Button>
              </div>
            </form>

            <Separator />
            <div className="break-all text-xs text-muted-foreground">Server: <span className="font-mono">{conn.endpoint}</span> · <span className={conn.status === "ready" ? "text-emerald-600" : "text-amber-600"}>{conn.status}</span></div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
