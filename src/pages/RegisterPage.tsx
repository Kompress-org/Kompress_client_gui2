import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useAuth } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTranslation } from "@/i18n";

export default function RegisterPage() {
  const nav = useNavigate();
  const auth = useAuth();
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [timezone, setTimezone] = useState("Europe/Bratislava");
  const [phoneCountry, setPhoneCountry] = useState("SK");
  const [error, setError] = useState("");

  async function onRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !/^[a-zA-Z0-9_.-]{3,}$/.test(username.trim())) { setError(tr("msg-username-must-be-at-least-3-characters-letters-digits")); return; }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(tr("msg-enter-a-valid-email-address")); return; }
    if (password.length < 8) { setError(tr("msg-password-must-be-at-least-8-characters")); return; }
    if (password !== confirmation) { setError(tr("msg-passwords-do-not-match")); return; }
    if (!timezone.trim()) { setError(tr("msg-timezone-is-required-e-g-europe-bratislava")); return; }
    auth.setBusy(true); setError("");
    try {
      const res = await api.register({ username: username.trim(), email: email.trim(), password, confirmation, timezone: timezone.trim(), phoneCountry: phoneCountry.trim().toUpperCase() });
      auth.setAuthenticated(true);
      auth.setUser(res.username, res.role, res.timezone, res.phone_country);
      try {
        const snap: any = await api.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      nav("/home");
    } catch (err: any) {
      setError(translateError(err));
    } finally { auth.setBusy(false); }
  }

  return (
    <div className="flex min-h-dvh items-start justify-center overflow-y-auto bg-muted/40 p-3 sm:p-6">
      <Card className="w-full max-w-[640px]">
        <CardHeader>
          <CardTitle className="text-2xl">{t("register-title")}</CardTitle>
          <CardDescription>{t("register-description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <form onSubmit={onRegister} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label>{t("field-username")}</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t("field-username")} /></div>
              <div className="space-y-2"><Label>{t("field-email")}</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr("gui-you-example-com")} /></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label>{t("login-password")}</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("login-password")} /></div>
              <div className="space-y-2"><Label>{t("register-confirm-password")}</Label><Input type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder={t("register-confirm-password")} /></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label>{t("field-timezone")}</Label><Input value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder={tr("gui-europe-bratislava")} /></div>
              <div className="space-y-2"><Label>{t("field-phone-country")}</Label><Input value={phoneCountry} onChange={(e) => setPhoneCountry(e.target.value.toUpperCase())} placeholder={tr("gui-sk")} /></div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" disabled={auth.busy}>{auth.busy ? t("register-creating") : t("register-button")}</Button>
              <Button type="button" variant="outline" disabled={auth.busy} onClick={() => nav("/login")}>{t("register-back-login")}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
