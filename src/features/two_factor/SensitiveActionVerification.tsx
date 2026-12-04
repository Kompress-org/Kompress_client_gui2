import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Hint } from "@/components/ui/hint";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/features/ssh_auth/AgentSelector";
import { sshAuth } from "@/features/ssh_auth/api";
import { AuthenticationMethod, describePolicy, methodLabel, twoFactor, type CodeKind, type SecuritySettings } from "./api";

export function SensitiveActionVerification({ onChanged }: { onChanged?: (settings: SecuritySettings) => void } = {}) {
  useUiLanguage();
  const id = useId();
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [selection, setSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function receive(value: SecuritySettings) {
    setSettings(value);
    onChanged?.(value);
  }

  useEffect(() => {
    let active = true;
    twoFactor.settings().then(value => { if (active) receive(value); }).catch(e => { if (active) setError(translateError(e)); });
    return () => { active = false; };
  }, []);

  async function refresh() {
    if (busy) return;
    setBusy(true);
    setError("");
    try { receive(await twoFactor.settings()); }
    catch (e) { setError(translateError(e)); }
    finally { setBusy(false); setPassword(""); setCode(""); }
  }

  async function verify(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      receive(await twoFactor.settings());
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
      setPassword("");
      setCode("");
    }
  }

  const satisfied = settings?.sensitive_satisfied === true;
  const effective = settings?.effective_sensitive_policy;

  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-1.5">{uiMessage("ui-message-cc783a211e2a")}<Hint id="ui-message-11cde915c598" /></CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{uiMessage("ui-message-1b5e2827ea86")}</span>
        <span>{settings ? describePolicy(settings.effective_sensitive_policy) : uiMessage("msg-loading")}</span>
        {settings && <Badge variant={satisfied ? "secondary" : "outline"}>
          {effective && effective.groups.length === 0 ? uiMessage("ui-message-6270cfe2d49c") : satisfied ? uiMessage("security-verified") : uiMessage("security-unverified")}
        </Badge>}
      </div>
      {settings && effective && effective.groups.length > 0 && !satisfied && <p className="text-sm text-muted-foreground">
         {uiMessage("ui-message-009096805f48")} </p>}
      {settings && effective && effective.groups.length === 0 && <p className="text-sm text-muted-foreground">
         {uiMessage("ui-message-75b2fe81e459")} </p>}
      {settings && settings.available_methods.includes(AuthenticationMethod.Password) && <div className="space-y-2">
        <Label htmlFor={`${id}-password`}>{uiMessage("field-current-password")}</Label>
        <Input
          id={`${id}-password`}
          type="password"
          autoComplete="current-password"
          value={password}
          disabled={busy}
          onChange={event => setPassword(event.target.value)}
        />
      </div>}
      {settings && settings.available_methods.includes(AuthenticationMethod.Totp) && <div className="space-y-2">
        <Label htmlFor={`${id}-code`}>{kind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
        <Input
          id={`${id}-code`}
          autoComplete="one-time-code"
          inputMode={kind === "authenticator" ? "numeric" : "text"}
          maxLength={64}
          value={code}
          disabled={busy}
          onChange={event => setCode(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-recovery`}
            checked={kind === "recovery"}
            disabled={busy}
            onCheckedChange={checked => { setKind(checked === true ? "recovery" : "authenticator"); setCode(""); }}
          />
          <Label htmlFor={`${id}-recovery`}>{uiMessage("ui-message-883b556c7c47")}</Label>
        </div>
      </div>}
      {(settings?.available_methods.includes(AuthenticationMethod.Password) || settings?.available_methods.includes(AuthenticationMethod.Totp)) && (
        <Button
          disabled={busy || (!password && !code.trim())}
          onClick={() => void verify(async () => { await twoFactor.verifyAction(password, code, kind); })}
        >
           {uiMessage("ui-message-3dea8fb31e5c")} </Button>
      )}
      {settings && settings.available_methods.includes(AuthenticationMethod.Ssh) && <div className="space-y-2 border-t pt-4">
        <AgentSelector id={`${id}-ssh`} value={selection} onChange={setSelection} disabled={busy} />
        <Button
          variant="outline"
          disabled={busy || !selection.fingerprint}
          onClick={() => void verify(async () => { await sshAuth.verify(selection.fingerprint, selection.agent); })}
        >
           {uiMessage("ui-message-290b9577225c")} </Button>
      </div>}
      <Button variant="outline" disabled={busy} onClick={() => void refresh()}>{uiMessage("ui-message-8b2757aa1e14")}</Button>
    </CardContent>
  </Card>;
}
