import { PageLayout } from "@/components/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { PageHeader } from "@/components/layout/PageHeader";

export default function ChangePasswordPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 8) { setError(tr("msg-new-password-must-be-at-least-8-characters")); return; }
    if (next !== confirm) { setError(tr("msg-passwords-do-not-match")); return; }
    if (next === current) { setError(tr("msg-new-password-must-differ-from-the-current-password")); return; }
    setBusy(true); setError(""); setOk("");
    try { await api.changePassword(current, next, confirm); setOk(tr("msg-password-changed")); setCurrent(""); setNext(""); setConfirm(""); } catch(err:any){ setError(translateError(err)); } finally { setBusy(false); }
  }

  return (
    <PageLayout>
      <PageHeader
        title={tr("password-title")}
        hint="gui-update-your-account-password"
      />
      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}
      {ok && (<FeedbackAlert tone="success">{ok}</FeedbackAlert>
      )}
      <Card>
        <CardHeader className="max-sm:px-4">
          <CardTitle className="flex items-center gap-1.5">{tr("nav-password")}<Hint id="settings-change-password-description" /></CardTitle>
        </CardHeader>
        <CardContent className="max-sm:px-4">
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="change-password-current">{tr("field-current-password")}<Hint id="ui-message-34fc3d190e69" /></Label>
              <Input id="change-password-current" type="password" autoComplete="current-password" className="max-sm:min-h-11" value={current} onChange={(e)=>setCurrent(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="change-password-new">{tr("field-new-password")}</Label>
              <Input id="change-password-new" type="password" autoComplete="new-password" className="max-sm:min-h-11" value={next} onChange={(e)=>setNext(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="change-password-confirm">{tr("field-confirm-new-password")}</Label>
              <Input id="change-password-confirm" type="password" autoComplete="new-password" className="max-sm:min-h-11" value={confirm} onChange={(e)=>setConfirm(e.target.value)} />
            </div>
            <Button type="submit" className="max-sm:min-h-11 max-sm:w-full" disabled={busy}>{busy?tr("msg-saving"):tr("msg-change-password")}</Button>
          </form>
        </CardContent>
      </Card>
    </PageLayout>
  );
}
