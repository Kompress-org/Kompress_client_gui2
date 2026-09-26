import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/features/ssh_auth/AgentSelector";
import { sshAuth } from "@/features/ssh_auth/api";
import { useAuth } from "@/stores/app";
import { AuthenticationMethod, PolicyScope, methodLabels, describePolicy, twoFactor, type AuthenticationPolicy, type CodeKind, type SecuritySettings } from "./api";

function Choices({ id, title, value, onChange, inherit, sensitive, disabled }: {
  id: string; title: string; value: AuthenticationPolicy | null; onChange: (value: AuthenticationPolicy | null) => void;
  inherit: boolean; sensitive: boolean; disabled: boolean;
}) {
  const groups = value?.groups ?? [];
  return <fieldset disabled={disabled} className="space-y-2 rounded border p-3">
    <legend className="px-1 font-medium">{title}</legend>
    {inherit && <div className="flex items-center gap-2">
      <Checkbox id={`${id}-inherit`} checked={value === null} disabled={disabled} onCheckedChange={checked => onChange(checked ? null : { groups: [{ methods: [AuthenticationMethod.Password] }] })} />
      <Label htmlFor={`${id}-inherit`}>Use superadmin minimums</Label>
    </div>}
    {(!inherit || value !== null) && <>
      {groups.map((group, index) => <div className="space-y-2 rounded border p-3" key={index}>
        <p className="text-sm">{index > 0 ? "OR — " : ""}Group {index + 1}: require all selected methods</p>
        {[AuthenticationMethod.Password, AuthenticationMethod.Ssh, AuthenticationMethod.Totp].map(method => <div className="flex items-center gap-2" key={method}>
          <Checkbox id={`${id}-${index}-${method}`} checked={group.methods.includes(method)} disabled={disabled}
            onCheckedChange={checked => onChange({ groups: groups.map((current, position) => position === index ? { methods: checked ? [...current.methods, method] : current.methods.filter(m => m !== method) } : current) })} />
          <Label htmlFor={`${id}-${index}-${method}`}>{methodLabels[method]}</Label>
        </div>)}
        <Button type="button" variant="outline" disabled={disabled} onClick={() => onChange({ groups: groups.filter((_, position) => position !== index) })}>Remove group {index + 1}</Button>
      </div>)}
      <Button type="button" variant="outline" disabled={disabled || groups.length >= 32} onClick={() => onChange({ groups: [...groups, { methods: [] }] })}>Add alternative group</Button>
      {groups.length === 0 && <p className="text-sm">{inherit ? "No additional requirements. Server minimums still apply." : "No requirements."}</p>}
      {!sensitive && <p className="text-sm">Each everyday group needs a password or SSH key.</p>}
      {invalidPolicy(value, sensitive) && <p role="alert" className="text-sm">Choose at least one method in every selected group, keep groups distinct, and include a password or SSH key for everyday access.</p>}
    </>}
  </fieldset>;
}

function invalidPolicy(policy: AuthenticationPolicy | null, sensitive: boolean): boolean {
  if (policy === null) return false;
  if (policy.groups.length === 0) return false;
  const keys = policy.groups.map(group => [...group.methods].sort().join(","));
  return policy.groups.length > 32 || new Set(keys).size !== keys.length || policy.groups.some(group => group.methods.length === 0 || (!sensitive && !group.methods.some(method => method === AuthenticationMethod.Password || method === AuthenticationMethod.Ssh)));
}

export function SecurityPolicyPanel({ scope = PolicyScope.User }: { scope?: PolicyScope } = {}) {
  const id = useId();
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [draft, setDraft] = useState<SecuritySettings | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [selection, setSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const server = scope === PolicyScope.Server;
  function receive(value: SecuritySettings, reset: boolean) {
    useAuth.getState().setRequiresSecuritySetup(!value.login_satisfied);
    setSettings(value);
    if (reset) setDraft(server ? { ...value, ...value.server_limits, login_policy: value.minimum_login_policy, sensitive_policy: value.minimum_sensitive_policy } : value);
  }
  useEffect(() => {
    let active = true;
    twoFactor.settings().then(value => { if (active) receive(value, true); }).catch(e => { if (active) setError(translateError(e)); });
    return () => { active = false; };
  }, [scope]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (e) { setError(translateError(e)); }
    finally { setBusy(false); setPassword(""); setCode(""); }
  }
  const editable = !!settings && (!server || settings.can_edit);
  return <Card data-testid={server ? "server-security-policy" : "user-security-policy"}>
    <CardHeader>
      <CardTitle>{server ? "Minimum security requirements" : "My security rules"}</CardTitle>
      <CardDescription>{server ? "These requirements apply to everyone. Users can add stricter rules." : "Choose what you need for everyday access and for sensitive actions. Superadmin minimums always apply."}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status">{message}</p>}
      {!settings && !error && <p>Loading security rules…</p>}
      {settings && <>
        <div className="space-y-1 text-sm">
          <p>Everyday minimum: {describePolicy(settings.minimum_login_policy)}</p>
          <p>Sensitive-action minimum: {describePolicy(settings.minimum_sensitive_policy)}</p>
          <p>Your everyday requirement: {describePolicy(settings.effective_login_policy)}</p>
          <p>Your sensitive-action requirement: {describePolicy(settings.effective_sensitive_policy)}</p>
          <p>{settings.effective_login_policy.groups.length === 0 ? "Everyday access requires no verification." : settings.login_satisfied ? "Everyday access verified." : "Complete verification or set up a required method to access the app."}</p>
          <p>{settings.effective_sensitive_policy.groups.length === 0 ? "Sensitive actions require no verification." : settings.sensitive_satisfied ? "Sensitive actions verified. Verification lasts five minutes." : "Verify the required methods before changing sensitive settings."}</p>
        </div>
        <div className="space-y-2 text-sm">
          <p>Methods configured on your account: {settings.available_methods.length > 0 ? settings.available_methods.map(method => methodLabels[method]).join(", ") : "None"}.</p>
          <p>Before requiring a method, set it up on your account. You must be able to satisfy the rules you save.</p>
          <div className="flex flex-wrap gap-3">
            <Link className="underline" to="/settings?tab=security&section=password">Set or change password</Link>
            <Link className="underline" to="/settings?tab=security&section=ssh">Manage SSH keys</Link>
            <Link className="underline" to="/settings?tab=security&section=authenticator">Set up authenticator</Link>
          </div>
        </div>
        <div className="space-y-3 rounded border p-3">
          <p className="font-medium">Verify your identity</p>
          <p className="text-sm">{settings.effective_login_policy.groups.length === 0 && settings.effective_sensitive_policy.groups.length === 0 ? "Your current rules require no verification. You can save changes without verifying." : "Complete one accepted group. You can verify its methods separately."}</p>
          {settings.available_methods.includes(AuthenticationMethod.Password) && <>
            <Label htmlFor={`${id}-password`}>Current password</Label>
            <Input data-testid="policy-password" id={`${id}-password`} type="password" autoComplete="current-password" value={password} disabled={busy} onChange={e => setPassword(e.target.value)} />
          </>}
          {settings.available_methods.includes(AuthenticationMethod.Totp) && <>
            <Label htmlFor={`${id}-code`}>{kind === "recovery" ? "Recovery code" : "Authenticator code"}</Label>
            <Input id={`${id}-code`} autoComplete="one-time-code" value={code} maxLength={64} disabled={busy} onChange={e => setCode(e.target.value)} />
            <div className="flex items-center gap-2"><Checkbox id={`${id}-recovery`} checked={kind === "recovery"} disabled={busy} onCheckedChange={checked => { setKind(checked ? "recovery" : "authenticator"); setCode(""); }} /><Label htmlFor={`${id}-recovery`}>Use a recovery code</Label></div>
          </>}
          {(settings.available_methods.includes(AuthenticationMethod.Password) || settings.available_methods.includes(AuthenticationMethod.Totp)) && <Button disabled={busy || (!password && !code.trim())} onClick={() => void run(async () => {
            await twoFactor.verifyAction(password, code, kind); receive(await twoFactor.settings(), false); setMessage("Verification recorded.");
          })}>Verify password or code</Button>}
          {settings.available_methods.includes(AuthenticationMethod.Ssh) && <>
            <AgentSelector id={`${id}-ssh`} value={selection} onChange={setSelection} disabled={busy} />
            <Button variant="outline" disabled={busy || !selection.fingerprint} onClick={() => void run(async () => {
              await sshAuth.verify(selection.fingerprint, selection.agent); receive(await twoFactor.settings(), false); setMessage("SSH key verified.");
            })}>Verify SSH key</Button>
          </>}
          <Button variant="outline" disabled={busy} onClick={() => void run(async () => receive(await twoFactor.settings(), false))}>Refresh verification status</Button>
        </div>
      </>}
      {draft && <>
        {server && !editable && <p>Only the superadmin can change these minimums.</p>}
        <p className="text-sm">Any one group is accepted. All selected methods within that group are required.</p>
        <p className="text-sm">{server ? "Remove all groups to require nothing. Saving applies these minimums to everyone, including you." : "Remove all groups to add no requirements beyond the server minimums."}</p>
        <Choices id={`${id}-login`} title="Everyday access" value={draft.login_policy} onChange={login_policy => setDraft({ ...draft, login_policy })} inherit={!server} sensitive={false} disabled={busy || !editable} />
        <Choices id={`${id}-sensitive`} title="Sensitive actions" value={draft.sensitive_policy} onChange={sensitive_policy => setDraft({ ...draft, sensitive_policy })} inherit={!server} sensitive disabled={busy || !editable} />
        <details className="space-y-3">
          <summary>Session limits</summary>
          <div className="flex items-center gap-2"><Checkbox id={`${id}-persistent`} checked={draft.allow_persistent_sign_in} disabled={busy || !editable} onCheckedChange={checked => setDraft({ ...draft, allow_persistent_sign_in: checked === true })} /><Label htmlFor={`${id}-persistent`}>Allow staying signed in</Label></div>
          <Label htmlFor={`${id}-idle`}>Ask again after inactivity (minutes; blank disables)</Label>
          <Input data-testid="policy-idle" id={`${id}-idle`} type="number" min={1} value={draft.idle_timeout_seconds === null ? "" : draft.idle_timeout_seconds / 60} disabled={busy || !editable} onChange={e => setDraft({ ...draft, idle_timeout_seconds: e.target.value ? Number(e.target.value) * 60 : null })} />
          <Label htmlFor={`${id}-session`}>Require sign-in again (hours; blank disables)</Label>
          <Input id={`${id}-session`} type="number" min={1} value={draft.reauthenticate_after_seconds === null ? "" : draft.reauthenticate_after_seconds / 3600} disabled={busy || !editable} onChange={e => setDraft({ ...draft, reauthenticate_after_seconds: e.target.value ? Number(e.target.value) * 3600 : null })} />
          <Label htmlFor={`${id}-unused`}>Expire unused access (days)</Label>
          <Input id={`${id}-unused`} type="number" min={1} value={draft.refresh_unused_seconds / 86400} disabled={busy || !editable} onChange={e => setDraft({ ...draft, refresh_unused_seconds: Number(e.target.value) * 86400 })} />
          {!server && <p className="text-sm">Shorter superadmin limits and restrictions still apply.</p>}
        </details>
        <Button disabled={busy || !editable || invalidPolicy(draft.login_policy, false) || invalidPolicy(draft.sensitive_policy, true) || ![draft.idle_timeout_seconds, draft.reauthenticate_after_seconds, draft.refresh_unused_seconds].every(v => v === null || (Number.isInteger(v) && v > 0 && v <= 4294967295))} onClick={() => void run(async () => {
          receive(await twoFactor.saveSettings(draft, password, code, kind, scope), true); setMessage(server ? "Minimum requirements saved." : "Your security rules are saved.");
        })}>{server ? "Save minimum requirements" : "Save my rules"}</Button>
      </>}
    </CardContent>
  </Card>;
}
