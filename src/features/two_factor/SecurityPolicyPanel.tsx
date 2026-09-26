import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { AgentSelector, type KeySelection } from "@/features/ssh_auth/AgentSelector";
import { sshAuth } from "@/features/ssh_auth/api";
import { useAuth } from "@/stores/app";
import { AuthenticationMethod, describePolicy, methodLabels, twoFactor, type AuthenticationGroup, type AuthenticationPolicy, type CodeKind, type SecuritySettings } from "./api";

const methods = [AuthenticationMethod.Password, AuthenticationMethod.Ssh, AuthenticationMethod.Totp];

function emptyPolicy(): AuthenticationPolicy {
  return { groups: [] };
}

function samePolicy(left: AuthenticationPolicy | null, right: AuthenticationPolicy | null): boolean {
  const key = (policy: AuthenticationPolicy | null) => JSON.stringify(policy?.groups.map(group => [...group.methods].sort()) ?? null);
  return key(left) === key(right);
}

function invalidPolicy(policy: AuthenticationPolicy | null): boolean {
  if (!policy) return false;
  const keys = policy.groups.map(group => [...group.methods].sort().join(","));
  return policy.groups.length > 32 || new Set(keys).size !== keys.size
    || policy.groups.some(group => group.methods.length === 0);
}

function combinePolicies(minimum: AuthenticationPolicy, personal: AuthenticationPolicy | null): AuthenticationPolicy {
  if (!personal || personal.groups.length === 0) return minimum;
  const groups: AuthenticationGroup[] = [];
  for (const serverGroup of minimum.groups) {
    for (const personalGroup of personal.groups) {
      const combined = [...serverGroup.methods, ...personalGroup.methods].filter((method, index, current) => current.indexOf(method) === index);
      if (!groups.some(group => samePolicy({ groups: [group] }, { groups: [combined] }))) groups.push(combined);
    }
  }
  return { groups };
}

function satisfiablePolicy(policy: AuthenticationPolicy | null, availableMethods: AuthenticationMethod[]): boolean {
  return !policy || policy.groups.length === 0 || policy.groups.some(group => group.methods.every(method => availableMethods.includes(method)));
}

function personalPolicyDescription(policy: AuthenticationPolicy | null, minimum: AuthenticationPolicy): string {
  return policy && policy.groups.length > 0 ? describePolicy(policy) : describePolicy(minimum);
}

function PolicyGroup({ id, index, group, disabled, onChange, onRemove }: {
  id: string; index: number; group: AuthenticationGroup; disabled: boolean;
  onChange: (group: AuthenticationGroup) => void; onRemove: () => void;
}) {
  return <div data-testid={`policy-group-${index}`} className="space-y-3 rounded border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm font-medium">{index > 0 ? `Alternative ${index + 1}` : "Personal methods"}</p>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRemove}>Remove</Button>
    </div>
    <p className="text-sm text-muted-foreground">All selected methods are required together.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {methods.map(method => {
        const checkboxId = `${id}-group-${index}-${method}`;
        return <div key={method} className="flex items-center gap-2">
          <Checkbox
            id={checkboxId}
            checked={group.methods.includes(method)}
            disabled={disabled}
            onCheckedChange={checked => onChange({
              methods: checked === true
                ? [...group.methods, method]
                : group.methods.filter(current => current !== method),
            })}
          />
          <Label htmlFor={checkboxId}>{methodLabels[method]}</Label>
        </div>;
      })}
    </div>
  </div>;
}

function PersonalPolicyEditor({ id, title, description, value, minimum, disabled, onChange }: {
  id: string; title: string; description: string; value: AuthenticationPolicy | null;
  minimum: AuthenticationPolicy; disabled: boolean; onChange: (policy: AuthenticationPolicy | null) => void;
}) {
  const custom = value !== null;
  const groups = value?.groups ?? [];
  const updateGroup = (index: number, group: AuthenticationGroup) => onChange({ groups: groups.map((current, position) => position === index ? group : current) });

  return <Card>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-inherit`}
          checked={!custom}
          disabled={disabled}
          onCheckedChange={checked => onChange(checked === true ? null : emptyPolicy())}
        />
        <Label htmlFor={`${id}-inherit`}>Use server minimum only</Label>
      </div>
      {!custom
        ? <div className="rounded border border-dashed p-3">
          <p className="font-medium">Following the server minimum</p>
          <p className="text-sm text-muted-foreground">{describePolicy(minimum)}</p>
        </div>
        : <>
          {groups.map((group, index) => <PolicyGroup
            key={index}
            id={id}
            index={index}
            group={group}
            disabled={disabled}
            onChange={group => updateGroup(index, group)}
            onRemove={() => onChange({ groups: groups.filter((_, position) => position !== index) })}
          />)}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={groups.length === 0 ? "default" : "outline"}
              disabled={disabled || groups.length >= 32}
              onClick={() => onChange({ groups: [...groups, { methods: [] }] })}
            >
              {groups.length === 0 ? "Add personal requirement" : "Add alternative"}
            </Button>
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>Return to server minimum</Button>
          </div>
        </>}
      <p className="text-sm text-muted-foreground">Personal rules are combined with the server minimum. They can make access stricter, but never weaker.</p>
    </CardContent>
  </Card>;
}

export function SecurityPolicyPanel() {
  const id = useId();
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [draft, setDraft] = useState<SecuritySettings | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [selection, setSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [busy, setBusy] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [message, setMessage] = useState("");

  function receive(value: SecuritySettings, resetDraft: boolean) {
    useAuth.getState().setRequiresSecuritySetup(!value.login_satisfied);
    setSettings(value);
    if (resetDraft) setDraft(value);
  }

  useEffect(() => {
    let active = true;
    twoFactor.settings().then(value => {
      if (!active) return;
      receive(value, true);
    }).catch(e => { if (active) setError(translateError(e)); });
    return () => { active = false; };
  }, []);

  async function verify(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      receive(await twoFactor.settings(), false);
      setMessage("Verification recorded. It lasts five minutes for sensitive actions.");
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
      setPassword("");
      setCode("");
    }
  }

  const availableMethods = settings?.available_methods ?? [];
  const changed = useMemo(() => {
    if (!settings || !draft) return false;
    return !samePolicy(settings.login_policy, draft.login_policy)
      || !samePolicy(settings.sensitive_policy, draft.sensitive_policy)
      || settings.allow_persistent_sign_in !== draft.allow_persistent_sign_in
      || settings.idle_timeout_seconds !== draft.idle_timeout_seconds
      || settings.reauthenticate_after_seconds !== draft.reauthenticate_after_seconds
      || settings.refresh_unused_seconds !== draft.refresh_unused_seconds;
  }, [settings, draft]);
  const invalid = !!draft && (invalidPolicy(draft.login_policy) || invalidPolicy(draft.sensitive_policy)
    || ![draft.idle_timeout_seconds, draft.reauthenticate_after_seconds, draft.refresh_unused_seconds]
      .every(value => value === null || (Number.isInteger(value) && value > 0 && value <= 4294967295)));
  const effectiveLogin = useMemo(() => {
    if (!settings || !draft) return null;
    return combinePolicies(settings.minimum_login_policy, draft.login_policy);
  }, [settings, draft]);
  const effectiveSensitive = useMemo(() => {
    if (!settings || !draft) return null;
    return combinePolicies(settings.minimum_sensitive_policy, draft.sensitive_policy);
  }, [settings, draft]);
  const unsatisfiable = !!draft && (!satisfiablePolicy(effectiveLogin, availableMethods) || !satisfiablePolicy(effectiveSensitive, availableMethods));

  function closeSaveDialog() {
    if (busy) return;
    setSaveOpen(false);
    setSaveError("");
    setPassword("");
    setCode("");
  }

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setSaveError("");
    try {
      const saved = await twoFactor.saveSettings(draft, password, code, kind);
      receive(saved, true);
      setSaveOpen(false);
      setPassword("");
      setCode("");
      setMessage("Your security rules are saved.");
    } catch (e) {
      setSaveError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  return <Card data-testid="user-security-policy">
    <CardHeader>
      <CardTitle>My security rules</CardTitle>
      <CardDescription>Add personal requirements on top of the server minimum. Your rules can make security stricter, but never weaker.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!settings && !error && <p className="text-sm text-muted-foreground">Loading your security rules…</p>}
      {settings && draft && <>
        <div className="grid gap-3 rounded border p-3 text-sm sm:grid-cols-2">
          <p><span className="font-medium">Server everyday:</span> {describePolicy(settings.minimum_login_policy)}</p>
          <p><span className="font-medium">Server sensitive:</span> {describePolicy(settings.minimum_sensitive_policy)}</p>
          <p><span className="font-medium">Your everyday:</span> {personalPolicyDescription(settings.login_policy, settings.minimum_login_policy)}</p>
          <p><span className="font-medium">Your sensitive:</span> {personalPolicyDescription(settings.sensitive_policy, settings.minimum_sensitive_policy)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Configured methods:</span>
          {availableMethods.length === 0
            ? <span className="text-muted-foreground">None</span>
            : availableMethods.map(method => <Badge key={method} variant="secondary">{methodLabels[method]}</Badge>)}
          <Badge variant={settings.login_satisfied ? "secondary" : "outline"}>
            {settings.effective_login_policy.groups.length === 0 ? "Everyday: no requirement" : settings.login_satisfied ? "Everyday verified" : "Everyday unverified"}
          </Badge>
          <Badge variant={settings.sensitive_satisfied ? "secondary" : "outline"}>
            {settings.effective_sensitive_policy.groups.length === 0 ? "Sensitive: no requirement" : settings.sensitive_satisfied ? "Sensitive verified" : "Sensitive unverified"}
          </Badge>
        </div>
        {unsatisfiable && <div className="rounded border border-warning/30 bg-warning-surface p-3 text-sm text-warning-surface-foreground">
          The combined rules include methods not configured on your account. Set up the missing method or choose another accepted group before saving.
        </div>}

        <PersonalPolicyEditor
          id={`${id}-login`}
          title="Everyday access"
          description="Extra requirements for normal use of the app."
          value={draft.login_policy}
          minimum={settings.minimum_login_policy}
          disabled={busy}
          onChange={login_policy => setDraft({ ...draft, login_policy })}
        />
        <PersonalPolicyEditor
          id={`${id}-sensitive`}
          title="Sensitive actions"
          description="Extra requirements for dangerous operations. Recent verification lasts five minutes."
          value={draft.sensitive_policy}
          minimum={settings.minimum_sensitive_policy}
          disabled={busy}
          onChange={sensitive_policy => setDraft({ ...draft, sensitive_policy })}
        />

        <Card>
          <CardHeader>
            <CardTitle>Session limits</CardTitle>
            <CardDescription>Blank optional fields use the server default. Personal values can shorten limits only.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-2 sm:col-span-2">
              <Checkbox
                id={`${id}-persistent`}
                checked={draft.allow_persistent_sign_in}
                disabled={busy}
                onCheckedChange={checked => setDraft({ ...draft, allow_persistent_sign_in: checked === true })}
              />
              <Label htmlFor={`${id}-persistent`}>Allow staying signed in</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-idle`}>Ask again after inactivity (minutes)</Label>
              <Input
                id={`${id}-idle`}
                data-testid="policy-idle"
                type="number"
                min={1}
                placeholder="Server default"
                value={draft.idle_timeout_seconds === null ? "" : draft.idle_timeout_seconds / 60}
                disabled={busy}
                onChange={event => setDraft({ ...draft, idle_timeout_seconds: event.target.value ? Number(event.target.value) * 60 : null })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-session`}>Require sign-in again (hours)</Label>
              <Input
                id={`${id}-session`}
                type="number"
                min={1}
                placeholder="Server default"
                value={draft.reauthenticate_after_seconds === null ? "" : draft.reauthenticate_after_seconds / 3600}
                disabled={busy}
                onChange={event => setDraft({ ...draft, reauthenticate_after_seconds: event.target.value ? Number(event.target.value) * 3600 : null })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-unused`}>Expire unused access (days)</Label>
              <Input
                id={`${id}-unused`}
                type="number"
                min={1}
                value={draft.refresh_unused_seconds / 86400}
                disabled={busy}
                onChange={event => setDraft({ ...draft, refresh_unused_seconds: Number(event.target.value) * 86400 })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verify your identity</CardTitle>
            <CardDescription>Use this to satisfy current access rules or prepare for sensitive actions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {settings.available_methods.includes(AuthenticationMethod.Password) && <div className="space-y-2">
              <Label htmlFor={`${id}-password`}>Current password</Label>
              <Input
                data-testid="policy-password"
                id={`${id}-password`}
                type="password"
                autoComplete="current-password"
                value={password}
                disabled={busy}
                onChange={event => setPassword(event.target.value)}
              />
            </div>}
            {settings.available_methods.includes(AuthenticationMethod.Totp) && <div className="space-y-2">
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
            {(settings.available_methods.includes(AuthenticationMethod.Password) || settings.available_methods.includes(AuthenticationMethod.Totp)) && (
              <Button
                disabled={busy || (!password && !code.trim())}
                onClick={() => void verify(async () => { await twoFactor.verifyAction(password, code, kind); })}
              >
                Verify password or code
              </Button>
            )}
            {settings.available_methods.includes(AuthenticationMethod.Ssh) && <div className="space-y-2 border-t pt-4">
              <AgentSelector id={`${id}-ssh`} value={selection} onChange={setSelection} disabled={busy} />
              <Button
                variant="outline"
                disabled={busy || !selection.fingerprint}
                onClick={() => void verify(async () => { await sshAuth.verify(selection.fingerprint, selection.agent); })}
              >
                Verify SSH key
              </Button>
            </div>}
            <div className="flex flex-wrap gap-3 text-sm">
              <Link className="underline" to="/settings?tab=security&section=password">Set or change password</Link>
              <Link className="underline" to="/settings?tab=security&section=ssh">Manage SSH keys</Link>
              <Link className="underline" to="/settings?tab=security&section=authenticator">Set up authenticator</Link>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-testid="user-policy-save"
            disabled={busy || invalid || !changed}
            onClick={() => { setSaveError(""); setSaveOpen(true); }}
          >
            Review and save
          </Button>
          <Button
            variant="outline"
            disabled={busy || !changed}
            onClick={() => receive(settings, true)}
          >
            Discard changes
          </Button>
        </div>
      </>}

      <Dialog open={saveOpen} onOpenChange={open => { if (!open) closeSaveDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm your security rules</DialogTitle>
            <DialogDescription>The server will apply its minimums and may ask for proof before saving.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {saveError && <ErrorAlert>{saveError}</ErrorAlert>}
            <div className="space-y-1 rounded border p-3 text-sm">
              <p><span className="font-medium">Everyday:</span> {draft && settings ? personalPolicyDescription(draft.login_policy, settings.minimum_login_policy) : "—"}</p>
              <p><span className="font-medium">Sensitive:</span> {draft && settings ? personalPolicyDescription(draft.sensitive_policy, settings.minimum_sensitive_policy) : "—"}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-proof-password`}>Current password</Label>
              <Input
                id={`${id}-proof-password`}
                type="password"
                autoComplete="current-password"
                value={password}
                disabled={busy}
                onChange={event => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-proof-code`}>{kind === "recovery" ? "Recovery code" : "Authenticator code"}</Label>
              <Input
                id={`${id}-proof-code`}
                autoComplete="one-time-code"
                maxLength={64}
                value={code}
                disabled={busy}
                onChange={event => setCode(event.target.value)}
              />
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${id}-proof-recovery`}
                  checked={kind === "recovery"}
                  disabled={busy}
                  onCheckedChange={checked => { setKind(checked === true ? "recovery" : "authenticator"); setCode(""); }}
                />
                <Label htmlFor={`${id}-proof-recovery`}>Use a recovery code</Label>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Leave proof empty if your current sensitive rules require none. For SSH-only rules, verify your SSH key first.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={closeSaveDialog}>Cancel</Button>
            <Button disabled={busy} onClick={() => void save()}>Save rules</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardContent>
  </Card>;
}
