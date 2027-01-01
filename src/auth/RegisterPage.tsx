import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { authApi } from "@/auth/api";
import { useAuth } from "@/auth/store";
import { recordsApi } from "@/records/api";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { BrandLogo } from "@/shared/ui/brand-logo";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Separator } from "@/shared/ui/separator";
import { useTranslation } from "@/i18n";
import { AuthFrame } from "@/auth/AuthFrame";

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
    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    if (!trimmedUsername || !/^[a-zA-Z0-9_.-]{3,}$/.test(trimmedUsername)) { setError(tr("msg-username-must-be-at-least-3-characters-letters-digits")); return; }
    if (!trimmedEmail) { setError(tr("msg-enter-a-valid-email-address")); return; }
    auth.setBusy(true);
    try {
      const [emailError] = await recordsApi.fieldValueErrors([{ fieldType: "email_address", value: trimmedEmail }], "");
      if (emailError) { setError(tr("msg-enter-a-valid-email-address")); return; }
      if (password.length > 0 && password.length < 8) { setError(tr("msg-password-must-be-at-least-8-characters")); return; }
      if (password !== confirmation) { setError(tr("msg-passwords-do-not-match")); return; }
      if (!timezone.trim()) { setError(tr("msg-timezone-is-required-e-g-europe-bratislava")); return; }
      const res = await authApi.register({ username: trimmedUsername, email: trimmedEmail, password, confirmation, timezone: timezone.trim(), phoneCountry: phoneCountry.trim().toUpperCase() });
      await useWorkspace.getState().resumeRecordBuffers(res.server_id, res.user_id);
      auth.setRequiresSecuritySetup(res.requires_security_setup);
      auth.setPermissions([]);
      auth.setAuthenticated(true);
      auth.setUser(res.username, res.role, res.timezone, res.phone_country, res.server_id, res.user_id);
      try {
        const snap: any = await authApi.getAuthorization();
        const perms: { object: string; action: string }[] = Array.isArray(snap?.permissions) ? snap.permissions : [];
        auth.setPermissions(perms);
      } catch {}
      nav("/home");
    } catch (err: any) {
      setError(translateError(err));
    } finally { auth.setBusy(false); }
  }

  const labelClass = "h-auto whitespace-normal break-words leading-normal";

  return (
    <AuthFrame>
      <Card className="w-full min-w-0 gap-5 overflow-hidden py-5 sm:gap-6 sm:py-6">
        <CardHeader className="min-w-0 shrink-0 gap-0 px-4 sm:px-6">
          <BrandLogo role="img" aria-label={tr("gui-kompress")} className="h-5 justify-self-start text-[#0000ff] dark:text-foreground" />
          <CardTitle className="mt-3 flex items-center gap-1.5 break-words text-2xl leading-tight">{t("register-title")}<Hint id="register-description" /></CardTitle>
        </CardHeader>
        {/* The fields never move: the error appears just above the button, and anything taller than the card scrolls inside it. */}
        <CardContent className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-1 sm:px-6">
          <form onSubmit={onRegister} aria-busy={auth.busy} className="layout-fields grid gap-x-5 gap-y-4" noValidate>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="register-username" className={labelClass}>{t("field-username")}</Label>
              <Input
                id="register-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t("field-username")}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="register-email" className={labelClass}>{t("field-email")}</Label>
              <Input
                id="register-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={tr("gui-you-example-com")}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="register-password" className={labelClass}>
                {t("login-password")}
                {" "}
                <span className="font-normal text-muted-foreground">{t("login-optional")}</span>
              </Label>
              <Input
                id="register-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("login-password-placeholder")}
                autoComplete="new-password"
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="register-confirmation" className={labelClass}>{t("register-confirm-password")}</Label>
              <Input
                id="register-confirmation"
                type="password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={t("register-confirm-password")}
                autoComplete="new-password"
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="register-timezone" className={labelClass}>{t("field-timezone")}</Label>
              <Input
                id="register-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder={tr("gui-europe-bratislava")}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="register-phone-country" className={labelClass}>{t("field-phone-country")}</Label>
              <Input
                id="register-phone-country"
                className="uppercase"
                value={phoneCountry}
                onChange={(e) => setPhoneCountry(e.target.value.toUpperCase())}
                placeholder={tr("gui-sk")}
                autoComplete="country"
                maxLength={2}
              />
            </div>
            {error && (
              <ErrorAlert className={auth.busy ? "col-span-full invisible" : "col-span-full"} descriptionClassName="break-words leading-normal">{error}</ErrorAlert>
            )}
            <Button type="submit" className="col-span-full w-full" disabled={auth.busy}>
              {auth.busy ? t("register-creating") : t("register-button")}
            </Button>
          </form>

          <Separator />
          <Button type="button" variant="outline" className="w-full md:w-auto md:self-start" disabled={auth.busy} onClick={() => nav("/login")}>
            {t("register-back-login")}
          </Button>
        </CardContent>
      </Card>
    </AuthFrame>
  );
}
