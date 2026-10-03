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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const table = "accounting_transfer_policy";
const classes = ["assets", "liabilities", "expenses", "revenue", "unclassified"] as const;
const operations = ["close", "destination", "carry_source", "carry_destination"] as const;
type Flag = "automatic_closing" | "allow_same_account" | "allow_different_account" | `${typeof operations[number]}_${typeof classes[number]}`;
type Policy = Record<Flag, boolean>;
const switches = ["automatic_closing", "allow_same_account", "allow_different_account"] as const;
const flags: Flag[] = [...switches, ...operations.flatMap((operation) => classes.map((kind): Flag => `${operation}_${kind}`))];
const defaults = Object.fromEntries(flags.map((flag) => [flag,
  switches.includes(flag as typeof switches[number]) || flag.startsWith("carry_")
  || ["close_expenses", "close_revenue", "destination_liabilities", "destination_unclassified"].includes(flag),
])) as Policy;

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
  const [saved, setSaved] = useState<Policy | null>(null);
  const [draft, setDraft] = useState<Policy>({ ...defaults });
  const [record, setRecord] = useState<{ id: string; revision: number } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const mounted = useRef(true);
  const dirty = saved !== null && flags.some((flag) => saved[flag] !== draft[flag]);

  async function load() {
    const [structure, response] = await Promise.all([api.getTableStructure(profile, table), api.getLastRecord(profile, table, "id")]);
    const columns = structure.columns ?? [];
    if (flags.some((flag) => !columns.some((column: { name: string }) => column.name === flag))) {
      throw new Error(tr("transfer-policy-invalid-response"));
    }
    const row = response.row;
    const policy = { ...defaults };
    if (row) for (const flag of flags) {
      const value = row.data?.[flag];
      if (!["true", "false", "t", "f"].includes(value)) throw new Error(tr("transfer-policy-invalid-response"));
      policy[flag] = value === "true" || value === "t";
    }
    if (row && (!Number.isSafeInteger(row.row_version) || row.row_version <= 0)) throw new Error(tr("transfer-policy-invalid-response"));
    if (!mounted.current) return;
    setRecord(row ? { id: String(response.last_id), revision: row.row_version } : null);
    setSaved(policy);
    setDraft({ ...policy });
  }

  useEffect(() => {
    mounted.current = true;
    void load().catch((cause) => { if (mounted.current) setError(translateError(cause)); })
      .finally(() => { if (mounted.current) setBusy(false); });
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (saved) setDraft({ ...saved });
    setError("");
  }), [saved]);

  async function save() {
    if (!editable || !saved || busy || !dirty) return;
    setBusy(true);
    setError("");
    setSuccess(false);
    try {
      const data = Object.fromEntries(flags.map((flag) => [flag, draft[flag] ? "true" : "false"]));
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

  function toggle(flag: Flag, checked: boolean) {
    setDraft((current) => ({ ...current, [flag]: checked }));
    setSuccess(false);
  }

  return <Card data-dirty={dirty}>
    <CardHeader>
      <CardTitle>{tr("transfer-policy-title")}</CardTitle>
      <CardDescription>{tr("transfer-policy-description")}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">{tr("transfer-policy-scope")}</p>
      {!editable && <p className="text-sm">{tr("transfer-policy-superadmin")}</p>}
      {busy && !saved && <p className="text-sm">{tr("gui-loading")}</p>}
      {saved && <>
        {switches.map((flag) => <div key={flag} className="flex items-center justify-between gap-4">
          <Label htmlFor={`transfer-${flag}`}>{tr(`transfer-policy-${flag}`)}</Label>
          <Switch id={`transfer-${flag}`} checked={draft[flag]} disabled={!editable || busy} onCheckedChange={(value) => toggle(flag, value)} />
        </div>)}
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>{tr("transfer-policy-class")}</TableHead>
            {operations.map((operation) => <TableHead key={operation}>{tr(`transfer-policy-${operation}`)}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>{classes.map((kind) => <TableRow key={kind}>
            <TableCell>{tr(`transfer-policy-${kind}`)}</TableCell>
            {operations.map((operation) => {
              const flag: Flag = `${operation}_${kind}`;
              return <TableCell key={operation}><Switch checked={draft[flag]} disabled={!editable || busy}
                aria-label={`${tr(`transfer-policy-${kind}`)}: ${tr(`transfer-policy-${operation}`)}`}
                onCheckedChange={(value) => toggle(flag, value)} /></TableCell>;
            })}
          </TableRow>)}</TableBody>
        </Table></div>
        <p className="text-sm text-muted-foreground">{tr("transfer-policy-rules")}</p>
        {editable && <div className="flex gap-2">
          <Button onClick={() => void save()} disabled={busy || !dirty}>{tr(busy ? "common-saving" : "settings-save-changes")}</Button>
          <Button variant="outline" disabled={busy || !dirty} onClick={() => { setDraft({ ...saved }); setError(""); }}>{tr("common-discard")}</Button>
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
