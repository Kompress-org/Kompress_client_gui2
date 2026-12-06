import { useEffect, useRef, useState } from "react";
import { accountingApi } from "@/modules/accounting/api";
import { useWorkspace } from "@/workspace/store";
import { formatTemporal } from "@/shared/temporal/temporal";
import { useTranslation, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Hint } from "@/shared/ui/hint";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { ClassBook, LineSection, LineTarget, WorkflowField as F, WorkflowOperation as O, type Workspace, type TableWorkflow, type WorkflowLine, type WorkflowValue } from "@/modules/accounting/lib/singleEntryAccounting";
import { changeWorkflowOperation, newWorkflow, newWorkflowLine, requiredWorkflowFields, workflowChoices, workflowFields } from "@/modules/accounting/lib/singleEntryWorkflows";
import { sectionLines } from "@/modules/accounting/lib/singleEntryDrafts";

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
    void accountingApi.singleEntryGetWorkspace({ profile_name: profile, period_id: "" }).then(value => { if (alive.current) setBooks(value); }).catch(() => {});
    void accountingApi.singleEntryGetTableWorkflow({ profile_name: profile, table_id: tableId }).then(value => {
      if (!alive.current) return;
      const initial = value.operation ? value : newWorkflow(tableId, O.Post);
      setSaved(initial); setDraft(initial);
    }).catch(cause => { if (alive.current) setError(translateError(cause)); });
    return () => { alive.current = false; };
  }, [profile, tableId]);
  useEffect(() => registerUnsavedDiscardHandler(() => setDraft(saved)), [saved]);
  const update = (patch: Partial<TableWorkflow>) => { setDraft(value => value ? { ...value, ...patch } : value); setNotice(""); };
  const columnOptions = (boolean = false) => columns.filter(column => !boolean || column.field_type.toLowerCase() === "boolean").map(column => <option key={column.column_id} value={column.column_id}>{column.name}</option>);
  if (!draft || !draft.operation) return <div>{error ? <ErrorAlert>{error}</ErrorAlert> : t("single-entry-loading")}</div>;
  const operation = draft.operation;
  const required = requiredWorkflowFields(operation, draft.lines.length > 0);
  type Reference = { id: string; label: string };
  function itemReferences(target: LineTarget): Reference[] | undefined {
    switch (target) {
      case LineTarget.CashAccount: return books?.cash_accounts.map(value => ({ id: value.id, label: `${value.name} · ${value.currency}` }));
      case LineTarget.Obligation: return books?.obligations.map(value => ({ id: value.id, label: `${value.document_number} · ${value.counterparty}` }));
      case LineTarget.RegisterItem: return books?.register_items.map(value => ({ id: value.id, label: `${value.reference} ${value.name}`.trim() }));
      default: return undefined;
    }
  }
  function valueEditor(value: WorkflowValue | null, onChange: (value: WorkflowValue) => void, field?: F, fieldReferences?: Reference[]) {
    const choices = field ? workflowChoices(field) : null;
    const references = fieldReferences ?? (field === F.Period ? books?.periods.map(value => ({ id: value.id, label: `${formatTemporal(value.starts_on)} – ${formatTemporal(value.ends_on)}` }))
      : field === F.OriginalPosting ? books?.postings.map(value => ({ id: value.id, label: `${value.document_number} · ${value.description}` }))
      : field === F.Classification ? books?.classes.filter(value => value.book !== ClassBook.Register && !value.archived).map(value => ({ id: value.id, label: `${value.name} · ${t(`single-entry-class-book-${value.book}`)}` }))
      : field === F.StatementLine ? books && sectionLines(books.form_lines, [LineSection.Asset, LineSection.Liability]).map(value => ({ id: value.id, label: `${value.label} · ${t(`single-entry-line-section-${value.section}`)}` })) : undefined);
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
      </select> : <Input required={field !== undefined && required.includes(field)} className="w-56 max-sm:w-full" aria-label={t("single-entry-workflow-constant")} type={field === F.Date || field === F.DueDate || field === F.IssueDate ? "date" : "text"} value={current.constant} onChange={event => onChange({ ...current, constant: event.target.value })} />)}
    </div>;
  }
  const setLine = (index: number, patch: Partial<WorkflowLine>) => update({ lines: draft.lines.map((line, i) => i === index ? { ...line, ...patch } : line) });
  function addLine() {
    if (!draft) return;
    const lines = [...draft.lines, newWorkflowLine(operation, LineTarget.CashAccount)];
    const missing = requiredWorkflowFields(operation, true).filter(field => !draft.fields.some(mapping => mapping.field === field));
    update({ lines, fields: [...draft.fields, ...missing.map(field => ({ field, value: { column_id: "", constant: "" } }))] });
  }
  function optional(line: WorkflowLine, index: number, name: "amount_accounting" | "amount" | "quantity", label: string) {
    const value = line[name];
    return <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!value} onChange={event => setLine(index, { [name]: event.target.checked ? { column_id: "", constant: "" } : null })} />{t(label, { currency: books?.accounting_currency ?? "" })}</label>
      {value && valueEditor(value, value => setLine(index, { [name]: value }))}
    </div>;
  }
  async function save() {
    if (!draft || saving.current) return;
    saving.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await accountingApi.singleEntrySaveTableWorkflow({ profile_name: profile, workflow: draft });
      useWorkspace.getState().bumpSchemaRevision();
      if (alive.current) { setDraft(result); setSaved(result); setNotice(t("msg-saved")); }
    } catch (cause) { if (alive.current) setError(translateError(cause)); }
    finally { saving.current = false; if (alive.current) setBusy(false); }
  }
  return <form className="space-y-4 rounded-lg border p-4 max-sm:p-3" data-dirty={dirty ? "true" : undefined} onSubmit={event => { event.preventDefault(); void save(); }}>
    <h2 className="flex items-center gap-1.5 font-semibold">{t("single-entry-workflow-title")}<Hint id="single-entry-workflow-help" /></h2>
    {error && <ErrorAlert>{error}</ErrorAlert>}{notice && <p role="status">{notice}</p>}
    <fieldset disabled={busy} className="space-y-4">
      <label className="grid gap-1 text-sm">{t("single-entry-workflow-operation")}<select className={selectClass} value={operation} onChange={event => {
        const next = Number(event.target.value) as O;
        void confirmUnsavedChanges(dirty).then(proceed => { if (proceed && alive.current) setDraft(changeWorkflowOperation(draft, next, books?.accounting_currency)); });
      }}>{Object.values(O).map(value => <option key={value} value={value}>{t(`single-entry-workflow-operation-${value}`)}</option>)}</select></label>
      <label className="grid gap-1 text-sm">{t("single-entry-workflow-posting-flag")}<select required className={selectClass} value={draft.posting_column_id} onChange={event => update({ posting_column_id: event.target.value })}><option value="">{t("single-entry-select")}</option>{columnOptions(true)}</select></label>
      {workflowFields[operation].map(field => {
        const mapping = draft.fields.find(mapping => mapping.field === field);
        const mandatory = required.includes(field);
        return <div key={field} className="grid gap-2 border-t pt-3 md:grid-cols-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={mandatory} checked={!!mapping} onChange={event => update({ fields: event.target.checked ? [...draft.fields, { field, value: { column_id: "", constant: "" } }] : draft.fields.filter(mapping => mapping.field !== field) })} />{t(`single-entry-workflow-field-${field}`)}{mandatory && " *"}</label>
          {mapping && valueEditor(mapping.value, value => update({ fields: draft.fields.map(mapping => mapping.field === field ? { ...mapping, value } : mapping) }), field)}
        </div>;
      })}
      {operation !== O.Reverse && <div className="space-y-3 border-t pt-3">
        <h3 className="flex items-center gap-1.5 font-medium">{t("single-entry-lines")}<Hint id="single-entry-workflow-lines-help" /></h3>
        {draft.lines.map((line, index) => <div key={index} className="grid gap-2 rounded border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <select className={selectClass} aria-label={t("single-entry-kind")} value={line.target} onChange={event => setLine(index, newWorkflowLine(operation, Number(event.target.value) as LineTarget))}>
              {Object.values(LineTarget).map(value => <option key={value} value={value}>{t(`single-entry-line-target-${value}`)}</option>)}
            </select>
            {line.target === LineTarget.Category ? <select required className={selectClass} aria-label={t("single-entry-category")} value={line.category_id} onChange={event => setLine(index, { category_id: event.target.value })}>
              <option value="" disabled>{t("single-entry-select")}</option>
              {books?.categories.filter(value => !value.archived || value.id === line.category_id).map(value => <option key={value.id} value={value.id}>{`${value.name} · ${t(`single-entry-category-kind-${value.kind}`)}`}</option>)}
            </select> : operation === O.SaveObligation && line.target === LineTarget.Obligation && !line.item
              ? <Button variant="outline" type="button" onClick={() => setLine(index, { item: { column_id: "", constant: "" } })}>{t("single-entry-this-obligation")}</Button>
              : valueEditor(line.item, item => setLine(index, { item }), undefined, itemReferences(line.target))}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={line.negate} onChange={event => setLine(index, { negate: event.target.checked })} />{t("single-entry-workflow-negate")}</label>
            <Button variant="outline" type="button" onClick={() => update({ lines: draft.lines.filter((_, i) => i !== index) })}>{t("single-entry-remove")}</Button>
          </div>
          {optional(line, index, "amount_accounting", "single-entry-accounting-amount")}
          {(line.target === LineTarget.CashAccount || line.target === LineTarget.Obligation) && optional(line, index, "amount", "single-entry-amount")}
          {line.target === LineTarget.RegisterItem && optional(line, index, "quantity", "single-entry-quantity")}
        </div>)}
        <Button variant="outline" type="button" onClick={addLine}>{t("single-entry-add-line")}</Button>
      </div>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={event => update({ enabled: event.target.checked })} />{t("single-entry-workflow-enabled")}</label>
      <div className="flex gap-2"><Button type="submit" disabled={!dirty && !!saved?.revision}>{t("single-entry-save")}</Button><Button type="button" variant="outline" onClick={() => { void confirmUnsavedChanges(dirty).then(proceed => { if (proceed && alive.current) setDraft(saved); }); }}>{t("common-cancel")}</Button></div>
    </fieldset>
  </form>;
}
