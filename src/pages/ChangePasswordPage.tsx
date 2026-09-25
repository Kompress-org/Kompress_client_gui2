import { PageLayout } from "@/components/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
        description={tr("gui-update-your-account-password")}
      />
      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}
      {ok && (<FeedbackAlert tone="success">{ok}</FeedbackAlert>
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
              <p className="text-sm text-muted-foreground">Your sensitive-action rules apply. Verify the required methods in My security rules. Leave this empty if your password is not needed or is already verified.</p>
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
    </PageLayout>
  );
}
