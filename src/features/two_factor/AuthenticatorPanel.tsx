import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { useAuth } from "@/stores/app";
import { twoFactor, type CodeKind, type FactorStatus, type Setup, type SecuritySettings } from "./api";

export function AuthenticatorPanel() {
  const [status, setStatus] = useState<FactorStatus | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const codes = useAuth((state) => state.enrollmentCodes);
  const setEnrollmentCodes = useAuth((state) => state.setEnrollmentCodes);
  useEffect(() => { let active = true; twoFactor.settings().then(value => { if (active) setSettings(value); }).catch(e => { if (active) setError(translateError(e)); }); return () => { active = false; }; }, []);
  useEffect(() => { let active = true; twoFactor.status().then(value => { if (active) setStatus(value); }).catch(e => { if (active) setError(translateError(e)); }); return () => { active = false; }; }, []);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (e) { setError(translateError(e)); }
    finally { setBusy(false); setPassword(""); setCode(""); }
  }
  async function receiveCodes(action: () => Promise<{ codes: string[] }>) {
    const result = await action();
    setEnrollmentCodes(result.codes);
    return result;
  }
  async function download() {
    const path = await save({ defaultPath: "komp-ac-recovery-codes.txt", filters: [{ name: "Text", extensions: ["txt"] }] });
    if (path) await writeTextFile(path, "komp_ac recovery codes\nKeep these somewhere safe. Each code can be used once, together with your password or SSH key.\n\n" + codes.join("\n") + "\n", { createNew: true, mode: 0o600 });
  }
  return <>
    <Dialog open={codes.length > 0} onOpenChange={(open) => { if (!open) setEnrollmentCodes([]); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save these recovery codes now</DialogTitle>
          <DialogDescription>
            Each code can replace an authenticator code once. Keep them separate from the device running your authenticator.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm font-medium text-destructive">
          These codes are shown only in this dialog. If you close it without saving them, they cannot be shown again.
        </p>
        <pre className="select-text overflow-x-auto rounded border p-3 text-sm">{codes.join("\n")}</pre>
        <DialogFooter>
          <Button disabled={busy} onClick={() => void run(download)}>Save recovery codes</Button>
          <Button variant="outline" onClick={() => setEnrollmentCodes([])}>I have saved these codes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Card>
    <CardHeader><CardTitle>Authenticator and recovery</CardTitle><CardDescription>Add a code from Google Authenticator or another compatible TOTP app to password and SSH sign-in.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status">{message}</p>}
      {status && <p>{status.enabled ? `Enabled · ${status.recovery_codes_remaining} recovery codes remaining` : "Not enabled"}</p>}
      {status?.enabled && status.recovery_codes_remaining <= 3 && <p>Only {status.recovery_codes_remaining} recovery codes remain. Replace them before you need account recovery again.</p>}
      {!status && <Button disabled={busy} onClick={() => void run(async () => setStatus(await twoFactor.status()))}>Load status</Button>}
      {setup ? <form className="max-w-lg space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => {
        const result = await receiveCodes(() => twoFactor.confirm(code)); setSetup(null);
        setStatus({ enabled: true, recovery_codes_remaining: result.codes.length, setup_available: true, can_replace_codes_from_recovery_session: false });

        setMessage("Authenticator enabled. Other sessions have been signed out.");
      }); }}>
        <p>Scan this QR code in your authenticator, or enter the setup key manually. Setup expires in 10 minutes.</p>
        <img alt="Authenticator setup QR code" width={256} height={256} src={`data:image/png;base64,${setup.qr_png_base64}`} />
        <Label htmlFor="totp-secret">Setup key</Label><Input id="totp-secret" readOnly value={setup.secret} />
        <Label htmlFor="totp-confirm-code">Six-digit code</Label><Input id="totp-confirm-code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value)} disabled={busy} />
        <div className="flex gap-2"><Button disabled={busy || !/^\d{6}$/.test(code)}>Confirm and enable</Button><Button type="button" variant="outline" disabled={busy} onClick={() => void run(async () => { await twoFactor.cancelSetup(); setSetup(null); })}>Cancel</Button></div>
      </form> : status && <div className="max-w-lg space-y-3">
        {!status.enabled && !status.setup_available && <p>Authenticator setup is unavailable. Ask the server administrator to configure it.</p>}
        <p className="text-sm">Verify the required methods in My security rules before changing authentication settings.</p>
        <Label htmlFor="totp-password">Current password (if needed)</Label><Input id="totp-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
        {status.enabled ? <>
          <Label htmlFor="totp-management-code">{kind === "recovery" ? "Recovery code" : "Authenticator code"}</Label>
          <Input id="totp-management-code" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} disabled={busy} maxLength={64} />
          <div className="flex items-center gap-2"><Checkbox id="totp-recovery" checked={kind === "recovery"} onCheckedChange={v => { setKind(v === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="totp-recovery">Use a recovery code</Label></div>
          {status.can_replace_codes_from_recovery_session && <div className="space-y-2 rounded border p-3">
            <p>Your recent recovery verification allows one replacement of your recovery codes within five minutes. Your sensitive-action requirements still apply.</p>
            <Button disabled={busy} onClick={() => void run(async () => {
              const result = await receiveCodes(() => twoFactor.recoverCodes(password));
              setStatus({ ...status, recovery_codes_remaining: result.codes.length, can_replace_codes_from_recovery_session: false });
            })}>Recover backup codes</Button>
          </div>}
          <p className="text-sm text-muted-foreground">Replacing recovery codes or disabling your authenticator signs out other sessions. Replacing recovery codes invalidates the previous set.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || (!password && !code)} onClick={() => void run(async () => {
              await twoFactor.verifyAction(password, code, kind); setStatus(await twoFactor.status()); setMessage("Verified for sensitive account actions for five minutes. Return to the action and try again.");
            })}>Verify sensitive actions</Button>
            <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
              const result = await receiveCodes(() => twoFactor.regenerate(password, code, kind)); setStatus({ ...status, recovery_codes_remaining: result.codes.length, can_replace_codes_from_recovery_session: false });
            })}>Replace recovery codes</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void run(async () => {
              setStatus(await twoFactor.disable(password, code, kind)); setMessage("Authenticator protection disabled. Other sessions have been signed out.");
            })}>Disable authenticator</Button>
          </div>
        </> : <Button disabled={busy || !status.setup_available} onClick={() => void run(async () => setSetup(await twoFactor.begin(password)))}>Set up authenticator</Button>}
      </div>}
      <Link className="block underline" to="/settings?tab=security&section=rules">My security rules and verification</Link>
      {settings && !setup && <div className="max-w-lg space-y-3 border-t pt-4">
        {settings.can_edit && <Link className="block underline" to="/permissions?tab=sign-in">Manage sign-in requirements for everyone</Link>}
        <Link className="block underline" to="/settings?tab=security&section=devices">Manage signed-in devices</Link>
      </div>}
    </CardContent>
    </Card>
  </>;
}
