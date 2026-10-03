import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { formatTemporal } from "@/lib/temporal";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { TaxCategory, WorkflowField as F, WorkflowOperation as O, type Workspace, type TableWorkflow, type WorkflowAllocation, type WorkflowValue } from "@/lib/singleEntryAccounting";
import { changeWorkflowOperation, newWorkflow, requiredWorkflowFields, workflowChoices, workflowFields } from "@/lib/singleEntryWorkflows";

type Column = { column_id: string; name: string; field_type: string };
const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
export function SingleEntryWorkflowEditor({ profile, tableId, columns }: { profile: string; tableId: string; columns: Column[] }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<TableWorkflow | null>(null);
  const [saved, setSaved] = useState<TableWorkflow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [books, setBooks] = useState<Workspace | null>(null);
  const alive = useRef(true);
  const saving = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    alive.current = true;
    void api.singleEntryGetWorkspace({ profile_name: profile, period_id: "" }).then(value => { if (alive.current) setBooks(value); }).catch(() => {});
    void api.singleEntryGetTableWorkflow({ profile_name: profile, table_id: tableId }).then(value => {
      if (!alive.current) return;
      const initial = value.operation ? value : newWorkflow(tableId, O.PostEntry);
      setSaved(initial); setDraft(initial);
    }).catch(cause => { if (alive.current) setError(translateError(cause)); });
    return () => { alive.current = false; };
  }, [profile, tableId]);
  useEffect(() => registerUnsavedDiscardHandler(() => setDraft(saved)), [saved]);
  const update = (patch: Partial<TableWorkflow>) => { setDraft(value => value ? { ...value, ...patch } : value); setNotice(""); };
  const columnOptions = (boolean = false) => columns.filter(column => !boolean || column.field_type.toLowerCase() === "boolean").map(column => <option key={column.column_id} value={column.column_id}>{column.name}</option>);
  if (!draft || !draft.operation) return <div>{error ? <ErrorAlert>{error}</ErrorAlert> : t("single-entry-loading")}</div>;
  const operation = draft.operation;
  function valueEditor(value: WorkflowValue | null, onChange: (value: WorkflowValue) => void, field?: F) {
    const choices = field ? workflowChoices(operation, field) : null;
    const references = field === F.Period || field === F.OpeningPeriod ? books?.periods.map(value => ({ id: value.id, label: `${formatTemporal(value.starts_on)} – ${formatTemporal(value.ends_on)}` }))
      : field === F.CashAccount ? books?.cash_accounts.map(value => ({ id: value.id, label: `${value.name} · ${value.currency}` }))
      : field === F.Obligation ? books?.obligations.map(value => ({ id: value.id, label: `${value.document_number} · ${value.counterparty}` }))
      : field === F.RegisterItem ? books?.register_items.map(value => ({ id: value.id, label: value.name }))
      : field === F.OriginalEntry ? books?.entries.map(value => ({ id: value.id, label: `${value.document_number} · ${value.description}` })) : undefined;
    const current = value ?? { column_id: "", constant: "" };
    return <div className="flex flex-wrap gap-2">
      <select className={selectClass} aria-label={t("single-entry-workflow-source")} value={current.column_id || "constant"} onChange={event => onChange({ column_id: event.target.value === "constant" ? "" : event.target.value, constant: "" })}>
        <option value="constant">{t("single-entry-workflow-constant")}</option>{columnOptions()}
        {current.column_id && !columns.some(column => column.column_id === current.column_id) && <option value={current.column_id}>{t("single-entry-workflow-missing-column")}</option>}
      </select>
      {!current.column_id && (choices ? <select required className={selectClass} aria-label={t("single-entry-workflow-constant")} value={current.constant} onChange={event => onChange({ ...current, constant: event.target.value })}>
        <option value="">{t("single-entry-select")}</option>{Object.values(choices.choices).map(value => <option key={value} value={value}>{t(`${choices.prefix}-${value}`)}</option>)}
      </select> : references ? <select className={selectClass} required aria-label={t("single-entry-workflow-constant")} value={current.constant} onChange={event => onChange({ ...current, constant: event.target.value })}>
        <option value="">{t("single-entry-select")}</option>{current.constant && !references.some(value => value.id === current.constant) && <option value={current.constant}>{current.constant}</option>}{references.map(value => <option key={value.id} value={value.id}>{value.label}</option>)}
      </select> : <Input required={field !== undefined && requiredWorkflowFields[operation].includes(field)} className="w-56" aria-label={t("single-entry-workflow-constant")} type={field === F.Date || field === F.DueDate ? "date" : "text"} value={current.constant} onChange={event => onChange({ ...current, constant: event.target.value })} />)}
    </div>;
  }
  async function save() {
    if (!draft || saving.current) return;
    saving.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.singleEntrySaveTableWorkflow({ profile_name: profile, workflow: draft });
      if (alive.current) { setDraft(result); setSaved(result); setNotice(t("msg-saved")); }
    } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setBusy(false); }
  }
  return <form className="space-y-4 rounded-lg border p-4" data-dirty={dirty ? "true" : undefined} onSubmit={event => { event.preventDefault(); void save(); }}>
    <h2 className="font-semibold">{t("single-entry-workflow-title")}</h2>
    <p className="text-sm text-muted-foreground">{t("single-entry-workflow-help")}</p>
    {error && <ErrorAlert>{error}</ErrorAlert>}{notice && <p role="status">{notice}</p>}
    <fieldset disabled={busy} className="space-y-4">
      <label className="grid gap-1 text-sm">{t("single-entry-workflow-operation")}<select className={selectClass} value={operation} onChange={event => {
        const next = Number(event.target.value) as O;
        void confirmUnsavedChanges(dirty).then(proceed => { if (proceed && alive.current) setDraft(changeWorkflowOperation(draft, next)); });
      }}>{Object.values(O).map(value => <option key={value} value={value}>{t(`single-entry-workflow-operation-${value}`)}</option>)}</select></label>
      <label className="grid gap-1 text-sm">{t("single-entry-workflow-posting-flag")}<select required className={selectClass} value={draft.posting_column_id} onChange={event => update({ posting_column_id: event.target.value })}><option value="">{t("single-entry-select")}</option>{columnOptions(true)}</select></label>
      {workflowFields[operation].map(field => {
        const mapping = draft.fields.find(mapping => mapping.field === field);
        const required = requiredWorkflowFields[operation].includes(field);
        return <div key={field} className="grid gap-2 border-t pt-3 md:grid-cols-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={required} checked={!!mapping} onChange={event => update({ fields: event.target.checked ? [...draft.fields, { field, value: { column_id: "", constant: "" } }] : draft.fields.filter(mapping => mapping.field !== field) })} />{t(`single-entry-workflow-field-${field}`)}{required && " *"}</label>
          {mapping && valueEditor(mapping.value, value => update({ fields: draft.fields.map(mapping => mapping.field === field ? { ...mapping, value } : mapping) }), field)}
        </div>;
      })}
      {operation !== O.ReverseEntry && <div className="space-y-3 border-t pt-3">
        <h3 className="font-medium">{t("single-entry-classification")}</h3><p className="text-sm text-muted-foreground">{t("single-entry-workflow-allocation-help")}</p>
        {draft.allocations.map((allocation, index) => <div key={index} className="flex flex-wrap items-center gap-2">
          <select className={selectClass} aria-label={t("single-entry-tax-category")} value={allocation.category} onChange={event => update({ allocations: draft.allocations.map((value, i) => i === index ? { ...value, category: Number(event.target.value) as WorkflowAllocation["category"] } : value) })}>{Object.values(TaxCategory).map(value => <option key={value} value={value}>{t(`single-entry-tax-${value}`)}</option>)}</select>
          {valueEditor(allocation.value, value => update({ allocations: draft.allocations.map((allocation, i) => i === index ? { ...allocation, value } : allocation) }))}
          <Button variant="outline" type="button" onClick={() => update({ allocations: draft.allocations.filter((_, i) => i !== index) })}>{t("single-entry-remove")}</Button>
        </div>)}
        <Button variant="outline" type="button" disabled={operation === O.PostRegisterMovement && draft.allocations.length > 0} onClick={() => update({ allocations: [...draft.allocations, { category: TaxCategory.ProductsAndServices, value: { column_id: "", constant: "" } }] })}>{t("single-entry-add-classification")}</Button>
      </div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={event => update({ enabled: event.target.checked })} />{t("single-entry-workflow-enabled")}</label>
      <div className="flex gap-2"><Button type="submit" disabled={!dirty && !!saved?.revision}>{t("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed && alive.current) setDraft(saved); }); }}>{t("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}
