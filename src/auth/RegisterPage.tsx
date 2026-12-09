import { translate as tr, translateError } from "@/i18n";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { authApi } from "@/auth/api";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { BrandLogo } from "@/shared/ui/brand-logo";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Separator } from "@/shared/ui/separator";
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
    if (password.length > 0 && password.length < 8) { setError(tr("msg-password-must-be-at-least-8-characters")); return; }
    if (password !== confirmation) { setError(tr("msg-passwords-do-not-match")); return; }
    if (!timezone.trim()) { setError(tr("msg-timezone-is-required-e-g-europe-bratislava")); return; }
    auth.setBusy(true); setError("");
    try {
      const res = await authApi.register({ username: username.trim(), email: email.trim(), password, confirmation, timezone: timezone.trim(), phoneCountry: phoneCountry.trim().toUpperCase() });
      useWorkspace.getState().resumeRecordBuffers(res.server_id, res.user_id);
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

  return (
    <div className="h-dvh min-w-0 overflow-y-auto bg-muted">
      <div className="mx-auto flex min-h-full w-full max-w-[1120px] items-center p-[10px]">
        <Card className="my-auto w-full min-w-0 gap-[16px] py-[16px]">
          <CardHeader className="min-w-0 gap-[4px] px-4 sm:px-[24px]">
            <BrandLogo role="img" aria-label={tr("gui-kompress")} className="h-5 justify-self-start text-[#0000ff] dark:text-foreground" />
            <CardTitle className="flex items-center gap-1.5 break-words text-2xl leading-tight">{t("register-title")}<Hint id="register-description" /></CardTitle>
          </CardHeader>
          <CardContent className="min-w-0 space-y-[14px] px-4 sm:px-[24px]">
            {error && (
              <ErrorAlert descriptionClassName="break-words">{error}</ErrorAlert>
            )}

            <form onSubmit={onRegister} className="layout-fields grid gap-x-[20px] gap-y-[12px]">
              <div className="min-w-0 space-y-[4px]">
                <Label
                  htmlFor="register-username"
                  className="h-auto whitespace-normal break-words leading-normal"
                >
                  {t("field-username")}
                </Label>
                <Input
                  id="register-username"
                  className="h-auto min-h-[44px] py-[6px]"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t("field-username")}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                />
              </div>
              <div className="min-w-0 space-y-[4px]">
                <Label
                  htmlFor="register-email"
                  className="h-auto whitespace-normal break-words leading-normal"
                >
                  {t("field-email")}
                </Label>
                <Input
                  id="register-email"
                  className="h-auto min-h-[44px] py-[6px]"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={tr("gui-you-example-com")}
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
              <div className="min-w-0 space-y-[4px]">
                <Label
                  htmlFor="register-password"
                  className="h-auto whitespace-normal break-words leading-normal"
                >
                  {t("login-password")}
                  {" "}
                  <span className="font-normal text-muted-foreground">{t("login-optional")}</span>
                </Label>
                <Input
                  id="register-password"
                  className="h-auto min-h-[44px] py-[6px]"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("login-password-placeholder")}
                  autoComplete="new-password"
                />
              </div>
              <div className="min-w-0 space-y-[4px]">
                <Label
                  htmlFor="register-confirmation"
                  className="h-auto whitespace-normal break-words leading-normal"
                >
                  {t("register-confirm-password")}
                </Label>
                <Input
                  id="register-confirmation"
                  className="h-auto min-h-[44px] py-[6px]"
                  type="password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  placeholder={t("register-confirm-password")}
                  autoComplete="new-password"
                />
              </div>
              <div className="min-w-0 space-y-[4px]">
                <Label
                  htmlFor="register-timezone"
                  className="h-auto whitespace-normal break-words leading-normal"
                >
                  {t("field-timezone")}
                </Label>
                <Input
                  id="register-timezone"
                  className="h-auto min-h-[44px] py-[6px]"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder={tr("gui-europe-bratislava")}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
              <div className="min-w-0 space-y-[4px]">
                <Label
                  htmlFor="register-phone-country"
                  className="h-auto whitespace-normal break-words leading-normal"
                >
                  {t("field-phone-country")}
                </Label>
                <Input
                  id="register-phone-country"
                  className="h-auto min-h-[44px] py-[6px] uppercase"
                  value={phoneCountry}
                  onChange={(e) => setPhoneCountry(e.target.value.toUpperCase())}
                  placeholder={tr("gui-sk")}
                  autoComplete="country"
                  maxLength={2}
                />
              </div>
              <Button
                type="submit"
                className="h-auto min-h-[44px] w-full whitespace-normal py-[6px] text-center col-span-full"
                disabled={auth.busy}
              >
                {auth.busy ? t("register-creating") : t("register-button")}
              </Button>
            </form>

            <Separator />
            <div className="flex min-w-0 flex-wrap gap-[8px] md:items-center md:justify-between">
              <Button
                type="button"
                className="h-auto min-h-[44px] w-full whitespace-normal py-[6px] text-center md:w-auto"
                variant="outline"
                disabled={auth.busy}
                onClick={() => nav("/login")}
              >
                {t("register-back-login")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
