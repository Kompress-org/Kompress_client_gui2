import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { useAuth } from "@/stores/app";
import { AuthenticationMethod, PolicyScope, describePolicy, methodLabels, twoFactor, type AuthenticationGroup, type AuthenticationPolicy, type CodeKind, type SecuritySettings } from "./api";

const allMethods = [AuthenticationMethod.Password, AuthenticationMethod.Ssh, AuthenticationMethod.Totp];

function emptyPolicy(): AuthenticationPolicy {
  return { groups: [] };
}

function sameGroups(left: AuthenticationPolicy | null, right: AuthenticationPolicy | null): boolean {
  const key = (policy: AuthenticationPolicy | null) => JSON.stringify(policy?.groups.map(group => [...group.methods].sort()) ?? []);
  return key(left) === key(right);
}

function invalidPolicy(policy: AuthenticationPolicy | null, sensitive: boolean): boolean {
  if (!policy) return true;
  if (policy.groups.length === 0) return false;
  const keys = policy.groups.map(group => [...group.methods].sort().join(","));
  return policy.groups.length > 32 || new Set(keys).size !== keys.length
    || policy.groups.some(group => group.methods.length === 0
      || (!sensitive && !group.methods.some(method => method === AuthenticationMethod.Password || method === AuthenticationMethod.Ssh)));
}

function satisfiablePolicy(policy: AuthenticationPolicy | null, availableMethods: AuthenticationMethod[]): boolean {
  return !policy || policy.groups.length === 0 || policy.groups.some(group => group.methods.every(method => availableMethods.includes(method)));
}

function RequirementGroup({ id, index, group, disabled, onChange, onRemove }: {
  id: string; index: number; group: AuthenticationGroup; disabled: boolean;
  onChange: (group: AuthenticationGroup) => void; onRemove: () => void;
}) {
  return <div className="space-y-3 rounded border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm font-medium">{index > 0 ? `Alternative ${index + 1}` : "Required methods"}</p>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRemove}>Remove</Button>
    </div>
    <p className="text-sm text-muted-foreground">Every selected method is required. Users can satisfy this group together.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {allMethods.map(method => {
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

function PolicyEditor({ id, title, description, value, sensitive, disabled, onChange }: {
  id: string; title: string; description: string; value: AuthenticationPolicy | null;
  sensitive: boolean; disabled: boolean; onChange: (policy: AuthenticationPolicy) => void;
}) {
  const groups = value?.groups ?? [];
  const updateGroup = (index: number, group: AuthenticationGroup) => onChange({ groups: groups.map((current, position) => position === index ? group : current) });

  return <Card>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {groups.length === 0
        ? <div className="rounded border border-dashed p-3"><p className="font-medium">No requirement</p><p className="text-sm text-muted-foreground">This claim is not required for its operation.</p></div>
        : groups.map((group, index) => <RequirementGroup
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
          {groups.length === 0 ? "Add requirement" : "Add alternative"}
        </Button>
        {groups.length > 0 && <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(emptyPolicy())}>Remove all requirements</Button>}
      </div>
      <p className="text-sm text-muted-foreground">Alternative groups mean “or.” Methods inside one group mean “and.”</p>
      {!sensitive && groups.length > 0 && <p className="text-sm">Every everyday group must include a password or SSH key.</p>}
      {invalidPolicy(value, sensitive) && <p role="alert" className="text-sm text-destructive">Choose at least one method in every selected group, keep groups distinct, and include a password or SSH key in everyday groups.</p>}
    </CardContent>
  </Card>;
}

export default function SignInRequirementsSection() {
  const id = useId();
  const [settings, setSettings] = useState<SecuritySettings | null>(null);
  const [draft, setDraft] = useState<SecuritySettings | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<CodeKind>("authenticator");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function receive(value: SecuritySettings, resetDraft: boolean) {
    useAuth.getState().setRequiresSecuritySetup(!value.login_satisfied);
    setSettings(value);
    if (resetDraft) {
      const limits = value.server_limits ?? value;
      setDraft({
        ...value,
        ...limits,
        login_policy: value.minimum_login_policy ?? emptyPolicy(),
        sensitive_policy: value.minimum_sensitive_policy ?? emptyPolicy(),
      });
    }
  }

  useEffect(() => {
    let active = true;
    twoFactor.settings().then(value => {
      if (!active) return;
      useAuth.getState().setRequiresSecuritySetup(!value.login_satisfied);
      setSettings(value);
      const limits = value.server_limits ?? value;
      setDraft({
        ...value,
        ...limits,
        login_policy: value.minimum_login_policy ?? emptyPolicy(),
        sensitive_policy: value.minimum_sensitive_policy ?? emptyPolicy(),
      });
    }).catch(e => { if (active) setError(translateError(e)); });
    return () => { active = false; };
  }, []);

  const availableMethods = settings?.available_methods ?? [];
  const canEdit = settings?.can_edit === true;
  const invalid = !!draft && (invalidPolicy(draft.login_policy, false) || invalidPolicy(draft.sensitive_policy, true)
    || ![draft.idle_timeout_seconds, draft.reauthenticate_after_seconds, draft.refresh_unused_seconds]
      .every(value => value === null || (Number.isInteger(value) && value > 0 && value <= 4294967295)));
  const unsatisfiable = !!draft && (!satisfiablePolicy(draft.login_policy, availableMethods) || !satisfiablePolicy(draft.sensitive_policy, availableMethods));
  const changed = useMemo(() => {
    if (!settings || !draft) return false;
    return !sameGroups(settings.minimum_login_policy ?? emptyPolicy(), draft.login_policy)
      || !sameGroups(settings.minimum_sensitive_policy ?? emptyPolicy(), draft.sensitive_policy)
      || settings.allow_persistent_sign_in !== draft.allow_persistent_sign_in
      || settings.idle_timeout_seconds !== draft.idle_timeout_seconds
      || settings.reauthenticate_after_seconds !== draft.reauthenticate_after_seconds
      || settings.refresh_unused_seconds !== draft.refresh_unused_seconds;
  }, [settings, draft]);

  function closeSaveDialog() {
    if (busy) return;
    setSaveOpen(false);
    setPassword("");
    setCode("");
  }

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await twoFactor.saveSettings(draft, password, code, kind, PolicyScope.Server);
      receive(saved, true);
      setSaveOpen(false);
      setPassword("");
      setCode("");
      setMessage("Sign-in requirements saved.");
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  return <Card data-testid="server-security-policy">
    <CardHeader>
      <CardTitle>Sign-in requirements</CardTitle>
      <CardDescription>Server-wide defaults for everyone. Personal rules can add stricter requirements. An empty selection requires nothing.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!settings && !error && <p className="text-sm text-muted-foreground">Loading sign-in requirements…</p>}
      {settings && draft && <>
        <div className="grid gap-3 rounded border p-3 text-sm sm:grid-cols-2">
          <p><span className="font-medium">Saved everyday:</span> {describePolicy(settings.minimum_login_policy)}</p>
          <p><span className="font-medium">Saved sensitive:</span> {describePolicy(settings.minimum_sensitive_policy)}</p>
          <p><span className="font-medium">Your methods:</span> {availableMethods.length > 0 ? availableMethods.map(method => methodLabels[method]).join(", ") : "None"}</p>
          <p><span className="font-medium">Changes:</span> {changed ? "Unsaved" : "Saved"}</p>
        </div>
        {unsatisfiable && <div className="rounded border border-warning/30 bg-warning-surface p-3 text-sm text-warning-surface-foreground">
          The selected policy cannot be satisfied with the methods currently configured on your account. Set up the missing method or choose another accepted group before saving.
        </div>}
        {!canEdit && <p className="text-sm">Only the superadmin can change these requirements.</p>}
        <PolicyEditor
          id={`${id}-login`}
          title="Everyday access"
          description="Required to use the normal app."
          value={draft.login_policy}
          sensitive={false}
          disabled={busy || !canEdit}
          onChange={login_policy => setDraft({ ...draft, login_policy })}
        />
        <PolicyEditor
          id={`${id}-sensitive`}
          title="Sensitive actions"
          description="Required before dangerous operations. Verification is short-lived."
          value={draft.sensitive_policy}
          sensitive
          disabled={busy || !canEdit}
          onChange={sensitive_policy => setDraft({ ...draft, sensitive_policy })}
        />
        <Card>
          <CardHeader>
            <CardTitle>Session defaults</CardTitle>
            <CardDescription>Personal rules can shorten these defaults, but not extend them.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-2 sm:col-span-2">
              <Checkbox
                id={`${id}-persistent`}
                checked={draft.allow_persistent_sign_in}
                disabled={busy || !canEdit}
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
                placeholder="Disabled"
                value={draft.idle_timeout_seconds === null ? "" : draft.idle_timeout_seconds / 60}
                disabled={busy || !canEdit}
                onChange={event => setDraft({ ...draft, idle_timeout_seconds: event.target.value ? Number(event.target.value) * 60 : null })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-session`}>Require sign-in again (hours)</Label>
              <Input
                id={`${id}-session`}
                type="number"
                min={1}
                placeholder="Disabled"
                value={draft.reauthenticate_after_seconds === null ? "" : draft.reauthenticate_after_seconds / 3600}
                disabled={busy || !canEdit}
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
                disabled={busy || !canEdit}
                onChange={event => setDraft({ ...draft, refresh_unused_seconds: Number(event.target.value) * 86400 })}
              />
            </div>
          </CardContent>
        </Card>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-testid="policy-save"
            disabled={busy || !canEdit || invalid || !changed}
            onClick={() => { setError(""); setSaveOpen(true); }}
          >
            Review and save
          </Button>
          <Button
            variant="outline"
            disabled={busy || !settings || (!changed && !error)}
            onClick={() => receive(settings, true)}
          >
            Discard changes
          </Button>
          <Link className="text-sm underline" to="/settings?tab=security&section=authenticator">Set up your own methods</Link>
        </div>
      </>}

      <Dialog open={saveOpen} onOpenChange={open => { if (!open) closeSaveDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm sign-in requirements</DialogTitle>
            <DialogDescription>The server remains authoritative and may ask for proof before saving this sensitive change.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1 rounded border p-3 text-sm">
              <p><span className="font-medium">Everyday:</span> {draft ? describePolicy(draft.login_policy) : "—"}</p>
              <p><span className="font-medium">Sensitive:</span> {draft ? describePolicy(draft.sensitive_policy) : "—"}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-proof-password`}>Current password</Label>
              <Input
                id={`${id}-proof-password`}
                data-testid="policy-password"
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
            <p className="text-sm text-muted-foreground">Leave proof empty if your current policy requires none. If SSH is required, verify it in Settings → Security first.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={closeSaveDialog}>Cancel</Button>
            <Button disabled={busy} onClick={() => void save()}>Save requirements</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardContent>
  </Card>;
}
