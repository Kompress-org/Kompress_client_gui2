import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { twoFactor, TotpRequirement, type CodeKind, type FactorStatus, type SecuritySettings } from "@/features/two_factor/api";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translate as tr, translateError } from "@/i18n";

export default function PolicyPage() {
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [status, setStatus] = useState<FactorStatus | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([twoFactor.settings(), twoFactor.status()]).then(([policy, factor]) => {
      if (active) { setSettings(policy); setStatus(factor); }
    }).catch(e => { if (active) setError(translateError(e)); });
    return () => { active = false; };
  }, []);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (e) { setError(translateError(e)); }
    finally { setBusy(false); setPassword(""); setCode(""); }
  }
  return <PageLayout>
    <PageHeader title={tr("nav-policy")} description="Application sign-in requirements for everyone. Only the superadmin can change them." />
    <Card>
      <CardHeader><CardTitle>Sign-in policy</CardTitle><CardDescription>Users inherit these requirements. Persistent sign-in renews access automatically, including after restarting the app.</CardDescription></CardHeader>
      <CardContent className="max-w-xl space-y-4">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {message && <p role="status">{message}</p>}
        {!settings && !error && <p>Loading policy…</p>}
        {settings && !settings.can_edit && <p>Only the superadmin can change application policy.</p>}
        {settings && status && <>
        <div className="flex items-center gap-2"><Checkbox id="security-persistent" checked={settings.allow_persistent_sign_in} disabled={busy || !settings.can_edit} onCheckedChange={v => setSettings({ ...settings, allow_persistent_sign_in: v === true })} /><Label htmlFor="security-persistent">Allow users to keep signed in</Label></div>
        <Label htmlFor="security-idle">Ask again after inactivity (minutes; blank disables)</Label>
        <Input id="security-idle" type="number" min={1} step={1} value={settings.idle_timeout_seconds === null ? "" : settings.idle_timeout_seconds / 60} disabled={busy || !settings.can_edit}
          onChange={e => setSettings({ ...settings, idle_timeout_seconds: e.target.value === "" ? null : Number(e.target.value) * 60 })} />
        <Label htmlFor="security-session">Require sign-in again (hours; blank disables)</Label>
        <Input id="security-session" type="number" min={1} step={1} value={settings.reauthenticate_after_seconds === null ? "" : settings.reauthenticate_after_seconds / 3600} disabled={busy || !settings.can_edit}
          onChange={e => setSettings({ ...settings, reauthenticate_after_seconds: e.target.value === "" ? null : Number(e.target.value) * 3600 })} />
        <Label htmlFor="security-unused">Expire access when the app has not connected (days)</Label>
        <Input id="security-unused" type="number" min={1} step={1} value={settings.refresh_unused_seconds / 86400} disabled={busy || !settings.can_edit}
          onChange={e => setSettings({ ...settings, refresh_unused_seconds: Number(e.target.value) * 86400 })} />
        <div className="flex items-center gap-2"><Checkbox id="security-totp" checked={settings.totp_requirement === TotpRequirement.Required} disabled={busy || !settings.can_edit} onCheckedChange={v => setSettings({ ...settings, totp_requirement: v === true ? TotpRequirement.Required : TotpRequirement.Optional })} /><Label htmlFor="security-totp">Require an authenticator for everyone</Label></div>
        {settings.can_edit && <>
          {!status.enabled && <p>Set up your own authenticator in <Link className="underline" to="/settings?tab=security">Security settings</Link> before requiring it for everyone.</p>}
          <Label htmlFor="policy-password">Current password</Label>
          <Input id="policy-password" type="password" autoComplete="current-password" value={password} disabled={busy} onChange={e => setPassword(e.target.value)} />
          {status.enabled && <>
            <Label htmlFor="policy-code">{kind === "recovery" ? "Recovery code" : "Authenticator code"}</Label>
            <Input id="policy-code" autoComplete="one-time-code" value={code} disabled={busy} maxLength={64} onChange={e => setCode(e.target.value)} />
            <div className="flex items-center gap-2"><Checkbox id="policy-recovery" checked={kind === "recovery"} onCheckedChange={v => { setKind(v === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="policy-recovery">Use a recovery code</Label></div>
          </>}
          <p className="text-sm">Confirm changes with your current password and, if enabled, a verification code. Changes apply to everyone, including existing sessions.</p>
          <Button disabled={busy || !password || (status.enabled && !code) || (settings.totp_requirement === TotpRequirement.Required && !status.enabled) || ![settings.idle_timeout_seconds, settings.reauthenticate_after_seconds, settings.refresh_unused_seconds].every(v => v === null || (Number.isInteger(v) && v > 0 && v <= 4294967295))} onClick={() => void run(async () => {
            setSettings(await twoFactor.saveSettings(settings, password, code, kind)); setMessage("Application sign-in policy saved.");
          })}>Save application policy</Button>
        </>}
        </>}
      </CardContent>
    </Card>
  </PageLayout>;
}
