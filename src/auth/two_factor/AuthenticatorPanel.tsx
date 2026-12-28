import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { Button } from "@/shared/ui/button";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Checkbox } from "@/shared/ui/checkbox";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { useAuth } from "@/auth/store";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { hasUnsavedCodes, markCodesSaved, noteCodesCopied } from "./recoveryCopies";
import { twoFactor, type CodeKind, type FactorStatus, type Setup, type SecuritySettings } from "./api";
import { authenticatorChange } from "../accountConfirmations";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";

export function AuthenticatorPanel() {
  useUiLanguage();
  const [status, setStatus] = useState<FactorStatus | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const username = useAuth(state => state.username);
  const guard = useGuardedAction(username, status, password, code, kind, busy);
  const codes = useAuth((state) => state.enrollmentCodes);
  const setEnrollmentCodes = useAuth((state) => state.setEnrollmentCodes);
  const dismiss = useDraftAction([codes, busy]);
  function closeCodes(acknowledged = false) {
    if (busy || !codes.length) return;
    void dismiss(!acknowledged && hasUnsavedCodes(codes) ? {
      title: uiMessage("recovery-close-title"),
      description: uiMessage("recovery-close-detail", { count: codes.length }),
      confirmLabel: uiMessage("recovery-close-without-saving"),
      destructive: true,
    } : null, () => {
      if (useAuth.getState().enrollmentCodes === codes) setEnrollmentCodes([]);
    });
  }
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
  function manage(action: "disable" | "replace", work: () => Promise<void>) {
    if (!status?.enabled || busy) return;
    void guard(authenticatorChange(username, status.recovery_codes_remaining, action), () => run(work));
  }
  async function download() {
    const path = await save({ defaultPath: "kompress-recovery-codes.txt", filters: [{ name: uiMessage("reports-datatype-text"), extensions: ["txt"] }] });
    if (!path) return;
    await writeTextFile(path, "Kompress recovery codes\nKeep these somewhere safe. Each code can be used once, together with your password or SSH key.\n\n" + codes.join("\n") + "\n", { createNew: true, mode: 0o600 });
    markCodesSaved(codes);
  }
  return <>
    <Dialog open={codes.length > 0} onOpenChange={(open) => { if (!open) closeCodes(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{uiMessage("ui-message-1f23ad399235")}</DialogTitle>
          <DialogDescription>
             {uiMessage("ui-message-eb206bd6e417")} </DialogDescription>
        </DialogHeader>
        <p className="text-sm font-medium text-destructive-text">
           {uiMessage("ui-message-57651de0abda")} </p>
        <pre onCopy={event => {
          if (event.isTrusted && !event.defaultPrevented) noteCodesCopied(codes, window.getSelection()?.toString() ?? "");
        }} className="select-text overflow-x-auto rounded border p-3 text-sm max-sm:max-h-[40dvh] max-sm:overflow-y-auto max-sm:text-center max-sm:text-base max-sm:leading-relaxed">{codes.join("\n")}</pre>
        <DialogFooter>
          <Button disabled={busy} onClick={() => void run(download)}>{uiMessage("ui-message-0688eccda2ca")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => closeCodes(true)}>{uiMessage("ui-message-9fba0361ea67")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Card>
    <CardHeader><CardTitle className="flex items-center gap-1.5">{uiMessage("ui-message-8566559104b1")}<Hint id="ui-message-f46565d3b0d6" /></CardTitle></CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status">{message}</p>}
      {status && <p>{status.enabled ? uiMessage("security-recovery-remaining", { count: status.recovery_codes_remaining }) : uiMessage("ui-message-2b0e80483609")}</p>}
      {status?.enabled && status.recovery_codes_remaining <= 3 && <p>{uiMessage("security-recovery-low", { count: status.recovery_codes_remaining })}</p>}
      {!status && <RefreshButton disabled={busy} onRefresh={() => run(async () => setStatus(await twoFactor.status()))} />}
      {setup ? <form className="max-w-lg space-y-3" onSubmit={e => { e.preventDefault(); void run(async () => {
        const result = await receiveCodes(() => twoFactor.confirm(code)); setSetup(null);
        setStatus({ enabled: true, recovery_codes_remaining: result.codes.length, setup_available: true, can_replace_codes_from_recovery_session: false });

        setMessage(uiMessage("ui-message-8ecbc35af61b"));
      }); }}>
        <p>{uiMessage("ui-message-6aaa6b29fb62")}</p>
        <img alt={uiMessage("ui-message-f154e1f3ccda")} width={256} height={256} className="max-sm:mx-auto max-sm:block max-sm:h-auto max-sm:max-w-full" src={`data:image/png;base64,${setup.qr_png_base64}`} />
        <Label htmlFor="totp-secret">{uiMessage("ui-message-5fa7f5f25451")}</Label><Input id="totp-secret" readOnly className="max-sm:font-mono" value={setup.secret} />
        <Label htmlFor="totp-confirm-code">{uiMessage("ui-message-3bcb66ee1a6f")}</Label><Input id="totp-confirm-code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value)} disabled={busy} />
        <div className="flex gap-2 max-sm:[&>button]:min-h-10 max-sm:[&>button]:flex-1"><Button disabled={busy || !/^\d{6}$/.test(code)}>{uiMessage("ui-message-378c67b30e24")}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => void run(async () => { await twoFactor.cancelSetup(); setSetup(null); })}>{uiMessage("bank-cancel")}</Button></div>
      </form> : status && <div className="max-w-lg space-y-3">
        {!status.enabled && !status.setup_available && <p>{uiMessage("ui-message-05983afc3c17")}</p>}
        <p className="text-sm">{uiMessage("ui-message-ed4b2df0f9ee")}</p>
        <Label htmlFor="totp-password">{uiMessage("ui-message-9f95762d06e9")}</Label><Input id="totp-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
        {status.enabled ? <>
          <Label htmlFor="totp-management-code">{kind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
          <Input id="totp-management-code" autoComplete="one-time-code" inputMode={kind === "authenticator" ? "numeric" : "text"} value={code} onChange={e => setCode(e.target.value)} disabled={busy} maxLength={64} />
          <div className="flex items-center gap-2"><Checkbox id="totp-recovery" checked={kind === "recovery"} onCheckedChange={v => { setKind(v === true ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor="totp-recovery">{uiMessage("ui-message-883b556c7c47")}</Label></div>
          {status.can_replace_codes_from_recovery_session && <div className="space-y-2 rounded border p-3">
            <p>{uiMessage("ui-message-5a34996ece82")}</p>
            <Button disabled={busy} onClick={() => manage("replace", async () => {
              const result = await receiveCodes(() => twoFactor.recoverCodes(password));
              setStatus({ ...status, recovery_codes_remaining: result.codes.length, can_replace_codes_from_recovery_session: false });
            })}>{uiMessage("ui-message-b30a9babb89c")}</Button>
          </div>}
          <p className="text-sm text-muted-foreground">{uiMessage("ui-message-45bcdd0e3fa2")}</p>
          <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:[&>button]:min-h-10">
            <Button disabled={busy || (!password && !code)} onClick={() => void run(async () => {
              await twoFactor.verifyAction(password, code, kind); setStatus(await twoFactor.status()); setMessage(uiMessage("ui-message-732d3e040231"));
            })}>{uiMessage("ui-message-01c93513bf9a")}</Button>
            <Button variant="outline" disabled={busy} onClick={() => manage("replace", async () => {
              const result = await receiveCodes(() => twoFactor.regenerate(password, code, kind)); setStatus({ ...status, recovery_codes_remaining: result.codes.length, can_replace_codes_from_recovery_session: false });
            })}>{uiMessage("ui-message-f203d58751e7")}</Button>
            <Button variant="destructive" disabled={busy} onClick={() => manage("disable", async () => {
              setStatus(await twoFactor.disable(password, code, kind)); setMessage(uiMessage("ui-message-b460c83fee7a"));
            })}>{uiMessage("ui-message-1c91497982ab")}</Button>
          </div>
        </> : <Button disabled={busy || !status.setup_available} onClick={() => void run(async () => setSetup(await twoFactor.begin(password)))}>{uiMessage("ui-message-334d116a6c0c")}</Button>}
      </div>}
      <Link className="block underline" to="/settings?tab=security&section=rules">{uiMessage("ui-message-591887ada004")}</Link>
      {settings && !setup && <div className="max-w-lg space-y-3 border-t pt-4">
        {settings.can_edit && <Link className="block underline" to="/permissions?tab=sign-in">{uiMessage("ui-message-2631c967d01b")}</Link>}
        <Link className="block underline" to="/settings?tab=security&section=devices">{uiMessage("ui-message-e087a4d231ff")}</Link>
      </div>}
    </CardContent>
    </Card>
  </>;
}
