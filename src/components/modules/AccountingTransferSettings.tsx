import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";

const table = "accounting_transfer_settings";
const flag = "unrestricted_transfers";

/**
 * @docs accounting.transfer-policy
 * A superadmin controls unrestricted_transfers for the selected profile in
 * accounting_transfer_settings. The default is off.
 * Off: expense/revenue accounts (N/V) close automatically into an equity and
 * liabilities (P) or unclassified destination. Existing same-account or mapped
 * carry-forward remains available.
 * On: any account class may be a closing source or destination. Expense/revenue
 * accounts still close automatically; additional sources must be selected in
 * accounting_closing_accounts, with the destination in profit_loss_transfer_rules.
 * Enabling the setting does not select accounts or move balances. Opening
 * mappings remain available.
 * Reopen all closed periods before changing the setting; approved profiles are
 * locked. Balance, currency, access and finalized-record protections still apply.
 * Policy changes are audited in accounting_transfer_policy_history.
 */
export function AccountingTransferSettings() {
  const auth = useAuth();
  const endpoint = useConnection((state) => state.endpoint);
  const workspace = useWorkspace();
  const [profile, setProfile] = useState(workspace.selectedProfile === "global" ? "" : workspace.selectedProfile);
  useTranslation();
  return <div className="space-y-4">
    <div className="max-w-sm space-y-2">
      <Label htmlFor="transfer-policy-profile">{tr("transfer-policy-profile")}</Label>
      <Select value={profile} onValueChange={async (value) => {
        if (await confirmDiscardUnsavedChanges()) setProfile(value);
      }}>
        <SelectTrigger id="transfer-policy-profile"><SelectValue placeholder={tr("transfer-policy-choose-profile")} /></SelectTrigger>
        <SelectContent>{workspace.profiles.filter((name) => name !== "global").map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    {profile && auth.authenticated && <PolicyForm key={JSON.stringify([profile, auth.serverId, auth.userId, auth.role, endpoint])} profile={profile} editable={auth.role === "superadmin"} />}
  </div>;
}

function PolicyForm({ profile, editable }: { profile: string; editable: boolean }) {
  useTranslation();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [draft, setDraft] = useState(false);
  const [record, setRecord] = useState<{ id: string; revision: number } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const mounted = useRef(true);
  const dirty = saved !== null && saved !== draft;

  async function load() {
    const [structure, response] = await Promise.all([api.getTableStructure(profile, table), api.getLastRecord(profile, table, "id")]);
    const columns = structure.columns ?? [];
    if (!columns.some((column: { name: string }) => column.name === flag)) {
      throw new Error(tr("transfer-policy-invalid-response"));
    }
    const row = response.row;
    let policy = false;
    if (row) {
      const value = row.data?.[flag];
      if (!["true", "false", "t", "f"].includes(value)) throw new Error(tr("transfer-policy-invalid-response"));
      policy = value === "true" || value === "t";
    }
    if (row && (!Number.isSafeInteger(row.row_version) || row.row_version <= 0)) throw new Error(tr("transfer-policy-invalid-response"));
    if (!mounted.current) return;
    setRecord(row ? { id: String(response.last_id), revision: row.row_version } : null);
    setSaved(policy);
    setDraft(policy);
  }

  useEffect(() => {
    mounted.current = true;
    void load().catch((cause) => { if (mounted.current) setError(translateError(cause)); })
      .finally(() => { if (mounted.current) setBusy(false); });
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (saved !== null) setDraft(saved);
    setError("");
  }), [saved]);

  async function save() {
    if (!editable || saved === null || busy || !dirty) return;
    setBusy(true);
    setError("");
    setSuccess(false);
    try {
      const data = { [flag]: draft ? "true" : "false" };
      if (record) await api.updateRecord(profile, table, record.id, data, record.revision);
      else await api.createRecord(profile, table, data);
      if (!mounted.current) return;
      await load();
      if (mounted.current) setSuccess(true);
    } catch (cause) {
      if (mounted.current) setError(translateError(cause));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return <Card data-dirty={dirty}>
    <CardHeader>
      <CardTitle>{tr("transfer-policy-title")}</CardTitle>
      <CardDescription>{tr("transfer-policy-description")}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">{tr("transfer-policy-scope")}</p>
      {!editable && <p className="text-sm">{tr("transfer-policy-superadmin")}</p>}
      {busy && saved === null && <p className="text-sm">{tr("gui-loading")}</p>}
      {saved !== null && <>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="unrestricted-accounting-transfers">{tr("transfer-policy-unrestricted")}</Label>
          <Switch id="unrestricted-accounting-transfers" checked={draft} disabled={!editable || busy}
            onCheckedChange={(value) => { setDraft(value); setSuccess(false); }} />
        </div>
        {editable && <div className="flex gap-2">
          <Button onClick={() => void save()} disabled={busy || !dirty}>{tr(busy ? "common-saving" : "settings-save-changes")}</Button>
          <Button variant="outline" disabled={busy || !dirty} onClick={() => { setDraft(saved); setError(""); }}>{tr("common-discard")}</Button>
        </div>}
      </>}
      <Button variant="outline" disabled={busy} onClick={async () => {
        if (!await confirmDiscardUnsavedChanges()) return;
        setBusy(true); setError(""); setSuccess(false);
        try { await load(); } catch (cause) { if (mounted.current) setError(translateError(cause)); }
        finally { if (mounted.current) setBusy(false); }
      }}>{tr("transfer-policy-reload")}</Button>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {success && <FeedbackAlert tone="success">{tr("transfer-policy-saved")}</FeedbackAlert>}
    </CardContent>
  </Card>;
}
