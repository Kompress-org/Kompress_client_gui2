import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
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
import { AuthenticationMethod, describePolicy, methodLabel, twoFactor, type AuthenticationGroup, type AuthenticationPolicy, type CodeKind, type SecuritySettings } from "./api";
import { samePolicy, invalidPolicy, combinePolicies, satisfiablePolicy } from "./policy";

const methods = [AuthenticationMethod.Password, AuthenticationMethod.Ssh, AuthenticationMethod.Totp];

function emptyPolicy(): AuthenticationPolicy {
  return { groups: [] };
}

function PolicyGroup({ id, index, group, disabled, onChange, onRemove }: {
  id: string; index: number; group: AuthenticationGroup; disabled: boolean;
  onChange: (group: AuthenticationGroup) => void; onRemove: () => void;
}) {
  useUiLanguage();
  return <div data-testid={`policy-group-${index}`} className="space-y-3 rounded border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm font-medium">{index > 0 ? uiMessage("security-alternative", { number: index + 1 }) : uiMessage("ui-message-8893f628875e")}</p>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRemove}>{uiMessage("bank-remove")}</Button>
    </div>
    <p className="text-sm text-muted-foreground">{uiMessage("ui-message-41d123a7c563")}</p>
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
          <Label htmlFor={checkboxId}>{methodLabel(method)}</Label>
        </div>;
      })}
    </div>
  </div>;
}

function PersonalPolicyEditor({ id, title, description, value, minimum, disabled, onChange }: {
  id: string; title: string; description: string; value: AuthenticationPolicy | null;
  minimum: AuthenticationPolicy; disabled: boolean; onChange: (policy: AuthenticationPolicy | null) => void;
}) {
  useUiLanguage();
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
        <Label htmlFor={`${id}-inherit`}>{uiMessage("ui-message-b455cc6744bc")}</Label>
      </div>
      {!custom
        ? <div className="rounded border border-dashed p-3">
          <p className="font-medium">{uiMessage("ui-message-a5e9e5a4c07f")}</p>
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
              {groups.length === 0 ? uiMessage("ui-message-383053214f2b") : uiMessage("ui-message-64064a0df3bc")}
            </Button>
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>{uiMessage("ui-message-ef9c9ff8f8dd")}</Button>
          </div>
        </>}
      <p className="text-sm text-muted-foreground">{uiMessage("ui-message-84f08ffc4448")}</p>
    </CardContent>
  </Card>;
}

export function SecurityPolicyPanel() {
  useUiLanguage();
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
      setMessage(uiMessage("ui-message-1d22ee8e1247"));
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
  const invalid = !!draft && (invalidPolicy(draft.login_policy, [AuthenticationMethod.Password, AuthenticationMethod.Ssh]) || invalidPolicy(draft.sensitive_policy)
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
    if (!draft || busy || invalid || unsatisfiable || !changed) return;
    setBusy(true);
    setSaveError("");
    try {
      const saved = await twoFactor.saveSettings(draft, password, code, kind);
      receive(saved, true);
      setSaveOpen(false);
      setPassword("");
      setCode("");
      setMessage(uiMessage("ui-message-fd2a9093a472"));
    } catch (e) {
      setSaveError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  return <Card data-testid="user-security-policy">
    <CardHeader>
      <CardTitle>{uiMessage("ui-message-4a5a4b5690c9")}</CardTitle>
      <CardDescription>{uiMessage("ui-message-939f96d1f18c")}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!settings && !error && <p className="text-sm text-muted-foreground">{uiMessage("ui-message-164bbddaa0e9")}</p>}
      {settings && draft && <>
        <div className="grid gap-3 rounded border p-3 text-sm sm:grid-cols-2">
          <p><span className="font-medium">{uiMessage("ui-message-1bc4c74f43a0")}</span> {describePolicy(settings.minimum_login_policy)}</p>
          <p><span className="font-medium">{uiMessage("ui-message-903994ebe080")}</span> {describePolicy(settings.minimum_sensitive_policy)}</p>
          <p><span className="font-medium">{uiMessage("ui-message-3f66ea8bc3c1")}</span> {describePolicy(settings.effective_login_policy)}</p>
          <p><span className="font-medium">{uiMessage("ui-message-2b305a9c076e")}</span> {describePolicy(settings.effective_sensitive_policy)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{uiMessage("ui-message-d0c6e0cf478d")}</span>
          {availableMethods.length === 0
            ? <span className="text-muted-foreground">{uiMessage("reports-none")}</span>
            : availableMethods.map(method => <Badge key={method} variant="secondary">{methodLabel(method)}</Badge>)}
          <Badge variant={settings.login_satisfied ? "secondary" : "outline"}>
            {settings.effective_login_policy.groups.length === 0 ? uiMessage("security-everyday-no-requirement") : settings.login_satisfied ? uiMessage("ui-message-5f466b77d013") : uiMessage("ui-message-7b3b7b997c6b")}
          </Badge>
          <Badge variant={settings.sensitive_satisfied ? "secondary" : "outline"}>
            {settings.effective_sensitive_policy.groups.length === 0 ? uiMessage("security-sensitive-no-requirement") : settings.sensitive_satisfied ? uiMessage("ui-message-ef160d32aff1") : uiMessage("ui-message-53cfc0067201")}
          </Badge>
        </div>
        {invalid && <ErrorAlert>{uiMessage("ui-message-c7acd1139708")}</ErrorAlert>}
        {!invalid && unsatisfiable && <div className="rounded border border-warning-text bg-warning-surface p-3 text-sm text-warning-surface-foreground">
           {uiMessage("ui-message-37f147f3cfab")} </div>}

        <PersonalPolicyEditor
          id={`${id}-login`}
          title={uiMessage("ui-message-109356d2cabc")}
          description={uiMessage("ui-message-0261a2b02558")}
          value={draft.login_policy}
          minimum={settings.minimum_login_policy}
          disabled={busy}
          onChange={login_policy => setDraft({ ...draft, login_policy })}
        />
        <PersonalPolicyEditor
          id={`${id}-sensitive`}
          title={uiMessage("ui-message-cc783a211e2a")}
          description={uiMessage("ui-message-bbdaa9fbc9bd")}
          value={draft.sensitive_policy}
          minimum={settings.minimum_sensitive_policy}
          disabled={busy}
          onChange={sensitive_policy => setDraft({ ...draft, sensitive_policy })}
        />

        <Card>
          <CardHeader>
            <CardTitle>{uiMessage("ui-message-0746102f0db8")}</CardTitle>
            <CardDescription>{uiMessage("ui-message-07dd1bd0b639")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-2 sm:col-span-2">
              <Checkbox
                id={`${id}-persistent`}
                checked={draft.allow_persistent_sign_in}
                disabled={busy}
                onCheckedChange={checked => setDraft({ ...draft, allow_persistent_sign_in: checked === true })}
              />
              <Label htmlFor={`${id}-persistent`}>{uiMessage("ui-message-c88507238a29")}</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-idle`}>{uiMessage("ui-message-202bf2fff1d3")}</Label>
              <Input
                id={`${id}-idle`}
                data-testid="policy-idle"
                type="number"
                min={1}
                placeholder={uiMessage("ui-message-42b998374988")}
                value={draft.idle_timeout_seconds === null ? "" : draft.idle_timeout_seconds / 60}
                disabled={busy}
                onChange={event => setDraft({ ...draft, idle_timeout_seconds: event.target.value ? Number(event.target.value) * 60 : null })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-session`}>{uiMessage("ui-message-4c29c1c1bb57")}</Label>
              <Input
                id={`${id}-session`}
                type="number"
                min={1}
                placeholder={uiMessage("ui-message-42b998374988")}
                value={draft.reauthenticate_after_seconds === null ? "" : draft.reauthenticate_after_seconds / 3600}
                disabled={busy}
                onChange={event => setDraft({ ...draft, reauthenticate_after_seconds: event.target.value ? Number(event.target.value) * 3600 : null })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-unused`}>{uiMessage("ui-message-01e9b6076e5a")}</Label>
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
            <CardTitle>{uiMessage("ui-message-ed32a9b23512")}</CardTitle>
            <CardDescription>{uiMessage("ui-message-3978b6d67674")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {settings.available_methods.includes(AuthenticationMethod.Password) && <div className="space-y-2">
              <Label htmlFor={`${id}-password`}>{uiMessage("field-current-password")}</Label>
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
              <Label htmlFor={`${id}-code`}>{kind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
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
                <Label htmlFor={`${id}-recovery`}>{uiMessage("ui-message-883b556c7c47")}</Label>
              </div>
            </div>}
            {(settings.available_methods.includes(AuthenticationMethod.Password) || settings.available_methods.includes(AuthenticationMethod.Totp)) && (
              <Button
                disabled={busy || (!password && !code.trim())}
                onClick={() => void verify(async () => { await twoFactor.verifyAction(password, code, kind); })}
              >
                 {uiMessage("ui-message-3dea8fb31e5c")} </Button>
            )}
            {settings.available_methods.includes(AuthenticationMethod.Ssh) && <div className="space-y-2 border-t pt-4">
              <AgentSelector id={`${id}-ssh`} value={selection} onChange={setSelection} disabled={busy} />
              <Button
                variant="outline"
                disabled={busy || !selection.fingerprint}
                onClick={() => void verify(async () => { await sshAuth.verify(selection.fingerprint, selection.agent); })}
              >
                 {uiMessage("ui-message-290b9577225c")} </Button>
            </div>}
            <Button variant="outline" disabled={busy} onClick={() => {
              setBusy(true);
              setError("");
              void twoFactor.settings().then(value => receive(value, false)).catch(e => setError(translateError(e))).finally(() => setBusy(false));
            }}>{uiMessage("ui-message-8b2757aa1e14")}</Button>
            <div className="flex flex-wrap gap-3 text-sm">
              <Link className="underline" to="/settings?tab=security&section=password">{uiMessage("ui-message-d728f05c68e8")}</Link>
              <Link className="underline" to="/settings?tab=security&section=ssh">{uiMessage("ui-message-13d888888d11")}</Link>
              <Link className="underline" to="/settings?tab=security&section=authenticator">{uiMessage("ui-message-334d116a6c0c")}</Link>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-testid="user-policy-save"
            disabled={busy || invalid || unsatisfiable || !changed}
            onClick={() => { setSaveError(""); setSaveOpen(true); }}
          >
             {uiMessage("ui-message-eef50cc19541")} </Button>
          <Button
            variant="outline"
            disabled={busy || !changed}
            onClick={() => receive(settings, true)}
          >
             {uiMessage("ui-message-f9bfa3dc7c8f")} </Button>
        </div>
      </>}

      <Dialog open={saveOpen} onOpenChange={open => { if (!open) closeSaveDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{uiMessage("ui-message-bd5322889331")}</DialogTitle>
            <DialogDescription>{uiMessage("ui-message-1dd730888a9b")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {saveError && <ErrorAlert>{saveError}</ErrorAlert>}
            <div className="space-y-1 rounded border p-3 text-sm">
              <p><span className="font-medium">{uiMessage("ui-message-667ba46dc538")}</span> {draft && settings ? describePolicy(effectiveLogin) : "—"}</p>
              <p><span className="font-medium">{uiMessage("ui-message-baa1f420ee48")}</span> {draft && settings ? describePolicy(effectiveSensitive) : "—"}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-proof-password`}>{uiMessage("field-current-password")}</Label>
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
              <Label htmlFor={`${id}-proof-code`}>{kind === "recovery" ? uiMessage("ui-message-5bda8302b5ec") : uiMessage("ui-message-eab111732640")}</Label>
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
                <Label htmlFor={`${id}-proof-recovery`}>{uiMessage("ui-message-883b556c7c47")}</Label>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{uiMessage("ui-message-c1c65e17594a")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={closeSaveDialog}>{uiMessage("bank-cancel")}</Button>
            <Button disabled={busy || invalid || unsatisfiable || !changed} onClick={() => void save()}>{uiMessage("carry-save-rules")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardContent>
  </Card>;
}
