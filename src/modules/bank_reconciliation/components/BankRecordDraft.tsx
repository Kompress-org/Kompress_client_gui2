import { useEffect, useRef, useState } from "react";
import { tablesApi } from "@/tables/api";
import { scriptsApi } from "@/scripts/api";
import { bankReconciliationApi } from "@/modules/bank_reconciliation/api";
import { translate as tr, translateError } from "@/i18n";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { acceptsOverride, type ValueWrite } from "@/records/lib/computedScripts";
import { buildRecordFieldDefinitions } from "@/records/lib/recordFields";
import { formScriptsFromResponse } from "@/records/lib/scripts";
import type { FieldDefinition } from "@/records/lib/state";
import { confirmDates } from "@/records/outsidePeriod/confirmDates";
import { dateColumns, datesToSave } from "@/records/outsidePeriod/datesToSave";
import type { BankBinding, BankEntry, BankTable, SourceBinding } from "@/modules/bank_reconciliation/bankReconciliation";
import { temporalInputType } from "@/shared/temporal/temporal";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";

export function BankRecordDraft({ profile, binding, source, table, entry, amount, onSaved, onCancel, onBusy }: {
  profile: string; binding: BankBinding; source: SourceBinding; table: BankTable; entry: BankEntry; amount: string;
  onSaved: () => Promise<void>; onCancel: () => void; onBusy: (busy: boolean) => void;
}) {
  const session = useWorkspaceSession();
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [displays, setDisplays] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const alive = useRef(true);
  const operation = useRef<{ data: string; id: string; createdAt: string } | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (!session?.isCurrent()) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    Promise.all([tablesApi.getTableStructure(profile, table.name), session.profileDetails(profile).fetch(), scriptsApi.getTableScripts(profile, table.name)])
      .then(([structure, details, scripts]) => {
        if (!isCurrent()) return;
        const definitions = buildRecordFieldDefinitions(structure.columns ?? [], details, table.name, formScriptsFromResponse(scripts)).filter((field) => !field.isComputed);
        const data: Record<string, string> = {};
        const put = (id: string, value: string) => { const column = table.columns.find((column) => column.id === id); if (column && value && definitions.some((field) => field.dataKey === column.name && !field.isAccountNumber)) data[column.name] = value; };
        const negative = entry.amount.amount.startsWith("-");
        put(source.amount_column_id, source.flow === 4 ? (negative ? "0" : amount) : source.flow === 1 && negative ? `-${amount}` : amount);
        if (source.flow === 4) put(source.credit_column_id, negative ? amount : "0");
        put(source.date_column_id, entry.booking_date);
        put(source.currency_column_id, entry.amount.currency);
        put(source.reference_column_id, entry.reference || entry.bank_reference);
        put(source.counterparty_column_id, entry.counterparty || entry.counterparty_iban);
        const account = table.columns.find((column) => column.id === source.account_column_id);
        if (account?.linked_table_id === binding.account_table_id) put(account.id, binding.account_row_id);
        setFields(definitions); setValues(data);
      }).catch((error) => { if (isCurrent()) setError(translateError(error)); })
      .finally(() => { if (isCurrent()) setLoading(false); });
    return () => { cancelled = true; };
  }, [profile, table.id, entry.id, source, binding, amount, session]);

  async function save() {
    if (busy || saved || loading) return;
    const data: Record<string, string | ValueWrite> = {};
    for (const field of fields) {
      const key = field.dataKey;
      if (acceptsOverride(field)) {
        const entered = Object.hasOwn(values, key);
        data[key] = entered ? { mode: "manual", value: values[key] } : { mode: "automatic" };
      } else if (values[key]) data[key] = values[key];
    }
    const serialized = JSON.stringify(data);
    if (operation.current?.data !== serialized) operation.current = { data: serialized, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    setBusy(true); onBusy(true); setError("");
    try {
      if (!await confirmDates(profile, datesToSave(data, dateColumns(fields)), () => alive.current && session?.isCurrent() !== false)) return;
      await bankReconciliationApi.bankCreateSourceRecord(profile, table.name, data, operation.current.id, operation.current.createdAt);
      if (!alive.current) return;
      setSaved(true); setDirty(false);
      await onSaved();
    } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { if (alive.current) setBusy(false); onBusy(false); }
  }

  return <div className="grid gap-3 rounded-lg border bg-muted p-4 max-sm:p-3" data-dirty={dirty ? "true" : undefined}>
    <p className="font-medium">{tr("bank-create-record")} · {table.name}</p>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {loading && <p role="status">{tr("msg-loading")}</p>}
    {saved ? <p role="status">{tr("bank-record-saved")}</p> : <fieldset disabled={busy || loading} className="grid gap-3 md:grid-cols-2">
      {fields.map((field) => <label key={field.dataKey} className="grid gap-1 text-sm">{field.originalDisplayName}
        {field.isLink && field.linkTargetTable ? <RecordLinkInput profile={profile} targetTable={field.linkTargetTable} displayColumns={field.linkDisplayColumns ?? []}
          selected={!!values[field.dataKey]} selectedDisplay={displays[field.dataKey] ?? values[field.dataKey] ?? ""}
          onClearSelection={() => { setValues((values) => ({ ...values, [field.dataKey]: "" })); setDirty(true); }}
          onSelect={(id, display) => { setValues((values) => ({ ...values, [field.dataKey]: id })); setDisplays((values) => ({ ...values, [field.dataKey]: display.join(" · ") })); setDirty(true); }} />
          : field.dataType.toLowerCase() === "boolean" ? <select className="h-9 rounded-md border bg-background px-2" value={values[field.dataKey] ?? ""}
            onChange={(event) => { setValues((values) => ({ ...values, [field.dataKey]: event.target.value })); setDirty(true); }}>
            <option value="">—</option><option value="true">{tr("bank-yes")}</option><option value="false">{tr("bank-no")}</option></select>
          : <Input type={temporalInputType(field.dataType) ?? "text"} value={values[field.dataKey] ?? ""}
            onChange={(event) => { setValues((values) => ({ ...values, [field.dataKey]: event.target.value })); setDirty(true); }} />}
        {acceptsOverride(field) && Object.hasOwn(values, field.dataKey) && (
          <Button type="button" variant="outline" size="sm" onClick={() => {
            setValues(current => {
              const next = { ...current };
              delete next[field.dataKey];
              return next;
            });
            setDirty(true);
          }}>{tr(field.linkedValue?.overridable ? "record-copied-reset" : "record-script-reset")}</Button>
        )}
      </label>)}
    </fieldset>}
    <p className="text-sm text-muted-foreground">{tr("bank-create-help")}</p>
    <div className="flex gap-2"><Button disabled={busy || loading || !fields.length} onClick={() => { if (saved) void onSaved(); else void save(); }}>{tr(saved ? "bank-analyse-again" : "bank-save-record")}</Button>
      <Button variant="outline" disabled={busy} onClick={onCancel}>{tr("bank-cancel")}</Button></div>
  </div>;
}
