import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/features/ssh_auth/AgentSelector";
import { sshAuth } from "@/features/ssh_auth/api";
import { AuthenticationMethod, describePolicy, methodLabels, twoFactor, type CodeKind, type SecuritySettings } from "./api";

export function SensitiveActionVerification({ onChanged }: { onChanged?: (settings: SecuritySettings) => void } = {}) {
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
      <CardTitle>Sensitive actions</CardTitle>
      <CardDescription>This is the shared verification required by password, authenticator, SSH, and other protected operations.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Requirement:</span>
        <span>{settings ? describePolicy(settings.effective_sensitive_policy) : "Loading…"}</span>
        {settings && <Badge variant={satisfied ? "secondary" : "outline"}>
          {effective && effective.groups.length === 0 ? "No verification required" : satisfied ? "Verified" : "Unverified"}
        </Badge>}
      </div>
      {settings && effective && effective.groups.length > 0 && !satisfied && <p className="text-sm text-muted-foreground">
        Complete one accepted group. Verification remains valid for five minutes.
      </p>}
      {settings && effective && effective.groups.length === 0 && <p className="text-sm text-muted-foreground">
        Your current policy does not require separate verification for sensitive actions.
      </p>}
      {settings && settings.available_methods.includes(AuthenticationMethod.Password) && <div className="space-y-2">
        <Label htmlFor={`${id}-password`}>Current password</Label>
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
        <Label htmlFor={`${id}-code`}>{kind === "recovery" ? "Recovery code" : "Authenticator code"}</Label>
        <Input
          id={`${id}-code`}
          autoComplete="one-time-code"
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
          <Label htmlFor={`${id}-recovery`}>Use a recovery code</Label>
        </div>
      </div>}
      {(settings?.available_methods.includes(AuthenticationMethod.Password) || settings?.available_methods.includes(AuthenticationMethod.Totp)) && (
        <Button
          disabled={busy || (!password && !code.trim())}
          onClick={() => void verify(async () => { await twoFactor.verifyAction(password, code, kind); })}
        >
          Verify password or code
        </Button>
      )}
      {settings && settings.available_methods.includes(AuthenticationMethod.Ssh) && <div className="space-y-2 border-t pt-4">
        <AgentSelector id={`${id}-ssh`} value={selection} onChange={setSelection} disabled={busy} />
        <Button
          variant="outline"
          disabled={busy || !selection.fingerprint}
          onClick={() => void verify(async () => { await sshAuth.verify(selection.fingerprint, selection.agent); })}
        >
          Verify SSH key
        </Button>
      </div>}
      <Button variant="outline" disabled={busy} onClick={() => void refresh()}>Refresh verification status</Button>
    </CardContent>
  </Card>;
}
