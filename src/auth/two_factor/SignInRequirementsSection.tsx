import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useId, useLayoutEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Hint } from "@/shared/ui/hint";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { useAuth } from "@/auth/store";
import { AuthenticationMethod, PolicyScope, describePolicy, methodLabel, twoFactor, type AuthenticationGroup, type AuthenticationPolicy, type CodeKind, type SecuritySettings } from "./api";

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
  useUiLanguage();
  return <div className="space-y-3 rounded border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-1.5 text-sm font-medium">{index > 0 ? uiMessage("security-alternative", { number: index + 1 }) : uiMessage("ui-message-ca5de6f1ce2a")}<Hint id="ui-message-39af172a327b" /></p>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRemove}>{uiMessage("bank-remove")}</Button>
    </div>
    <div className="grid gap-2 sm:grid-cols-3">
      {allMethods.map(method => {
        const checkboxId = `${id}-group-${index}-${method}`;
        return <div key={method} className="flex items-center gap-2 max-sm:min-h-9">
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

function PolicyEditor({ id, title, value, sensitive, disabled, onChange }: {
  id: string; title: string; value: AuthenticationPolicy | null;
  sensitive: boolean; disabled: boolean; onChange: (policy: AuthenticationPolicy) => void;
}) {
  useUiLanguage();
  const groups = value?.groups ?? [];
  const updateGroup = (index: number, group: AuthenticationGroup) => onChange({ groups: groups.map((current, position) => position === index ? group : current) });

  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-1.5">{title}<Hint id={[sensitive ? "ui-message-e3ce26e5894d" : "ui-message-d762b5e116f9", "ui-message-503321ee3c0f", !sensitive && groups.length > 0 && "ui-message-cf11ce6248fd"]} /></CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      {groups.length === 0
        ? <div className="rounded border border-dashed p-3"><p className="font-medium">{uiMessage("ui-message-e9decc76b599")}</p></div>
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
          {groups.length === 0 ? uiMessage("ui-message-2d4936b2187a") : uiMessage("ui-message-64064a0df3bc")}
        </Button>
        {groups.length > 0 && <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(emptyPolicy())}>{uiMessage("ui-message-3ba78d791780")}</Button>}
      </div>
      {invalidPolicy(value, sensitive) && <p role="alert" className="text-sm text-destructive-text">{uiMessage("ui-message-bb9fed8e0443")}</p>}
    </CardContent>
  </Card>;
}

export default function SignInRequirementsSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  useUiLanguage();
  const navigate = useNavigate();
  const confirm = useConfirm();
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
  const guard = useActionGuard(settings, draft, busy);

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
    const limits = settings.server_limits ?? settings;
    return !sameGroups(settings.minimum_login_policy ?? emptyPolicy(), draft.login_policy)
      || !sameGroups(settings.minimum_sensitive_policy ?? emptyPolicy(), draft.sensitive_policy)
      || limits.allow_persistent_sign_in !== draft.allow_persistent_sign_in
      || limits.idle_timeout_seconds !== draft.idle_timeout_seconds
      || limits.reauthenticate_after_seconds !== draft.reauthenticate_after_seconds
      || limits.refresh_unused_seconds !== draft.refresh_unused_seconds;
  }, [settings, draft]);

  useLayoutEffect(() => {
    onDirtyChange(changed);
    return () => onDirtyChange(false);
  }, [changed, onDirtyChange]);

  useEffect(() => {
    if (settings && changed) return registerUnsavedDiscardHandler(() => receive(settings, true));
  }, [settings, changed]);

  function discardPolicy(leave = false) {
    if (!settings || busy) return;
    void guard(async isCurrent => {
      if (changed && !await confirm({
        title: uiMessage("grants-discard-title"),
        description: uiMessage("permissions-drop-policy"),
        confirmLabel: uiMessage("common-discard"),
        destructive: true,
      })) return;
      if (!isCurrent()) return;
      if (leave) navigate("/settings?tab=security&section=authenticator");
      else receive(settings, true);
    });
  }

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
      setMessage(uiMessage("ui-message-4c3e95e0359c"));
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  }

  return <Card data-testid="server-security-policy">
    <CardHeader>
      <CardTitle className="flex items-center gap-1.5">{uiMessage("perm-sign-in-requirements")}<Hint id="ui-message-d12a61535259" /></CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!settings && !error && <p className="text-sm text-muted-foreground">{uiMessage("ui-message-dbbfd616675d")}</p>}
      {settings && draft && <>
        <div className="grid gap-3 rounded border p-3 text-sm sm:grid-cols-2">
          <p><span className="font-medium">{uiMessage("ui-message-8bbc98058fec")}</span> {describePolicy(settings.minimum_login_policy)}</p>
          <p><span className="font-medium">{uiMessage("ui-message-23a80f77b873")}</span> {describePolicy(settings.minimum_sensitive_policy)}</p>
          <p><span className="font-medium">{uiMessage("ui-message-6bac07780c00")}</span> {availableMethods.length > 0 ? availableMethods.map(method => methodLabel(method)).join(", ") : uiMessage("reports-none")}</p>
          <p><span className="font-medium">{uiMessage("ui-message-17c97d5fd575")}</span> {changed ? uiMessage("security-unsaved") : uiMessage("record-state-saved")}</p>
        </div>
        {unsatisfiable && <div className="rounded border border-warning-text bg-warning-surface p-3 text-sm text-warning-surface-foreground">
           {uiMessage("ui-message-8ee71a14a099")} </div>}
        {!canEdit && <p className="text-sm">{uiMessage("ui-message-6f39ae0faa72")}</p>}
        <PolicyEditor
          id={`${id}-login`}
          title={uiMessage("ui-message-109356d2cabc")}
          value={draft.login_policy}
          sensitive={false}
          disabled={busy || !canEdit}
          onChange={login_policy => setDraft({ ...draft, login_policy })}
        />
        <PolicyEditor
          id={`${id}-sensitive`}
          title={uiMessage("ui-message-cc783a211e2a")}
          value={draft.sensitive_policy}
          sensitive
          disabled={busy || !canEdit}
          onChange={sensitive_policy => setDraft({ ...draft, sensitive_policy })}
        />
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">{uiMessage("ui-message-287728823d3d")}<Hint id="ui-message-df5ef0b57e5f" /></CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center gap-2 sm:col-span-2">
              <Checkbox
                id={`${id}-persistent`}
                checked={draft.allow_persistent_sign_in}
                disabled={busy || !canEdit}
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
                placeholder={uiMessage("inventory-workflow-disabled")}
                value={draft.idle_timeout_seconds === null ? "" : draft.idle_timeout_seconds / 60}
                disabled={busy || !canEdit}
                onChange={event => setDraft({ ...draft, idle_timeout_seconds: event.target.value ? Number(event.target.value) * 60 : null })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-session`}>{uiMessage("ui-message-4c29c1c1bb57")}</Label>
              <Input
                id={`${id}-session`}
                type="number"
                min={1}
                placeholder={uiMessage("inventory-workflow-disabled")}
                value={draft.reauthenticate_after_seconds === null ? "" : draft.reauthenticate_after_seconds / 3600}
                disabled={busy || !canEdit}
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
             {uiMessage("ui-message-eef50cc19541")} </Button>
          <Button
            variant="outline"
            disabled={busy || !settings || (!changed && !error)}
            onClick={() => discardPolicy()}
          >
             {uiMessage("ui-message-f9bfa3dc7c8f")} </Button>
          <Link
            className="text-sm underline"
            to="/settings?tab=security&section=authenticator"
            onClick={event => {
              if (!changed) return;
              event.preventDefault();
              discardPolicy(true);
            }}
          >{uiMessage("ui-message-075952c05cad")}</Link>
        </div>
      </>}

      <Dialog open={saveOpen} onOpenChange={open => { if (!open) closeSaveDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{uiMessage("ui-message-393763c0eb96")}</DialogTitle>
            <DialogDescription>{uiMessage("ui-message-e85a6a1352c5")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1 rounded border p-3 text-sm">
              <p><span className="font-medium">{uiMessage("ui-message-667ba46dc538")}</span> {draft ? describePolicy(draft.login_policy) : "—"}</p>
              <p><span className="font-medium">{uiMessage("ui-message-baa1f420ee48")}</span> {draft ? describePolicy(draft.sensitive_policy) : "—"}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-proof-password`}>{uiMessage("field-current-password")}</Label>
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
            <p className="text-sm text-muted-foreground">{uiMessage("ui-message-a68941cbf124")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={closeSaveDialog}>{uiMessage("bank-cancel")}</Button>
            <Button disabled={busy} onClick={() => void save()}>{uiMessage("ui-message-e563c0d91bec")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CardContent>
  </Card>;
}
