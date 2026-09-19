import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { uiText } from "@/lib/uiText";

export default function ChangePasswordPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!current.trim()) { setError(tr("msg-current-password-is-required")); return; }
    if (next.length < 8) { setError(tr("msg-new-password-must-be-at-least-8-characters")); return; }
    if (next !== confirm) { setError(tr("msg-passwords-do-not-match")); return; }
    if (next === current) { setError(tr("msg-new-password-must-differ-from-the-current-password")); return; }
    setBusy(true); setError(""); setOk("");
    try { await api.changePassword(current, next, confirm); setOk(tr("msg-password-changed")); setCurrent(""); setNext(""); setConfirm(""); } catch(err:any){ setError(translateError(err)); } finally { setBusy(false); }
  }

  return (
    <div className="max-w-lg space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{tr("password-title")}</h1>
        <p className={uiText.help}>{tr("gui-update-your-account-password")}</p>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {ok && (
        <Alert>
          <AlertDescription>{ok}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{tr("nav-password")}</CardTitle>
          <CardDescription>{tr("settings-change-password-description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-2">
              <Label>{tr("field-current-password")}</Label>
              <Input type="password" value={current} onChange={(e)=>setCurrent(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>{tr("field-new-password")}</Label>
              <Input type="password" value={next} onChange={(e)=>setNext(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>{tr("field-confirm-new-password")}</Label>
              <Input type="password" value={confirm} onChange={(e)=>setConfirm(e.target.value)} />
            </div>
            <Button type="submit" disabled={busy}>{busy?tr("msg-saving"):tr("msg-change-password")}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
