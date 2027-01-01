import { useEffect, useRef, useState } from "react";
import { recordsApi } from "@/records/api";
import { accountingApi } from "@/modules/accounting/api";
import { tablesApi } from "@/tables/api";
import { translate as tr, translateError } from "@/i18n";
import { useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceTableName } from "@/workspace/workspaceCache";
import { moduleScope, POSTING_TEMPLATES_MODULE } from "@/modules/shared/modules";
import { todayDateString } from "@/records/lib/behaviour";
import { amountOf } from "@/shared/utils/money";
import { buildRecordFieldDefinitions } from "@/records/lib/recordFields";
import type { FieldDefinition } from "@/records/lib/state";
import { confirmDates } from "@/records/outsidePeriod/confirmDates";
import { dayOf } from "@/records/outsidePeriod/datesToSave";
import {
  POSTING_TEMPLATES_TABLE, postingTemplateRequest, postingTemplatesFromHits,
  type PostingTemplateDescription, type PostingTemplateInput, type PostingTemplatePreview, type PostingTemplateSummary,
} from "@/modules/accounting/lib/postingTemplates";
import { useAuth } from "@/auth/store";
import { needsNewPreview, postingOperation, type PostingOperation } from "@/modules/accounting/lib/postingReview";
import { postingInputChanges } from "@/modules/accounting/lib/postingTemplateDraft";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { LedgerLineTable, LedgerTotals, type LedgerLine } from "@/modules/accounting/components/LedgerLines";
import { moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

type Form = { description: PostingTemplateDescription; links: Record<string, FieldDefinition> };

const PREVIEW_DELAY_MS = 400;

export function PostingTemplateDialog({ profile, table, disabled, onApplied }: {
  profile: string;
  table: string;
  disabled: boolean;
  onApplied: (insertedId: string | undefined) => Promise<void>;
}) {
  const auth = useAuth();
  const session = useWorkspaceSession();
  const modules = useModuleConfiguration(moduleScope(profile));
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<PostingTemplateSummary[] | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [requestedTemplate, setRequestedTemplate] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [documentNumber, setDocumentNumber] = useState("");
  const [date, setDate] = useState("");
  const [initialDate, setInitialDate] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [displays, setDisplays] = useState<Record<string, string>>({});
  const [loadedPreview, setLoadedPreview] = useState<{ request: string; preview: PostingTemplatePreview } | null>(null);
  const [previewRefresh, setPreviewRefresh] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState("");
  const operation = useRef<PostingOperation | null>(null);
  const previewSequence = useRef(0);
  const guard = useActionGuard(session, profile, table, open, templateId, documentNumber, date, values);
  const confirm = useConfirm();
  const changes = postingInputChanges(initialDate, documentNumber, date, values);
  const dirty = open && changes.closing;
  const name = form?.description.name || templates?.find((template) => template.id === templateId)?.name || table;
  const discardDescription = dirty ? tr("template-posting-discard", { name, table }) : undefined;

  useEffect(() => dirty ? registerUnsavedDiscardHandler(() => setOpen(false)) : undefined, [dirty]);

  function changeOpen(next: boolean) {
    if (applying || open === next) return;
    if (next) {
      const today = todayDateString(auth.timezone);
      setTemplateId(""); setRequestedTemplate(""); setForm(null); setDocumentNumber(""); setDate(today); setInitialDate(today);
      setValues({}); setDisplays({}); setLoadedPreview(null); setError(""); setPreviewError(""); operation.current = null;
      setOpen(true);
      return;
    }
    void guard(async (isCurrent) => {
      if (await confirmUnsavedChanges(dirty, discardDescription) && isCurrent()) setOpen(false);
    });
  }

  function chooseTemplate(next: string) {
    const replacement = templates?.find((template) => template.id === next);
    if (applying || loading || next === templateId || !replacement) return;
    void guard(async (isCurrent) => {
      if (changes.switching && !await confirm({
        title: tr("gui-discard-unsaved-changes"),
        description: tr("template-posting-switch", { name, replacement: replacement.name }),
        confirmLabel: tr("template-posting-switch-label"), destructive: true,
      })) return;
      if (isCurrent() && session?.isCurrent()) setRequestedTemplate(next);
    });
  }

  useEffect(() => {
    if (!open || !session?.isCurrent()) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    setTemplateId(""); setRequestedTemplate(""); setForm(null);
    setTemplates(null); setError(""); setLoading(true);
    void (async () => {
      const catalog = await session.tableCatalog(profile).fetch();
      const target = catalog.find((candidate) => workspaceTableName(candidate) === table);
      if (!isCurrent() || !target) return [];
      const response = await recordsApi.searchTableByColumn(profile, POSTING_TEMPLATES_TABLE, "target_table_id", String(target.id), 200);
      return postingTemplatesFromHits(response.hits ?? []);
    })().then((next) => { if (isCurrent()) setTemplates(next); })
      .catch((cause) => { if (isCurrent()) setError(translateError(cause)); })
      .finally(() => { if (isCurrent()) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, profile, table, session]);

  useEffect(() => {
    if (!open || !requestedTemplate || !session?.isCurrent()) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    setError(""); setLoading(true);
    void Promise.all([
      accountingApi.describePostingTemplate(profile, requestedTemplate),
      tablesApi.getTableStructure(profile, table),
      session.profileDetails(profile).fetch(),
    ]).then(([description, structure, details]) => {
      if (!isCurrent()) return;
      const fields = buildRecordFieldDefinitions(structure.columns ?? [], details, table);
      const links = Object.fromEntries(description.inputs.flatMap((input) => {
        const field = input.kind === "record" ? fields.find((candidate) => candidate.dataKey === input.targetColumnName) : undefined;
        return field?.isLink && field.linkTargetTable ? [[input.key, field]] : [];
      }));
      setTemplateId(requestedTemplate); setForm({ description, links });
      setValues({}); setDisplays({}); setLoadedPreview(null); setPreviewError("");
    }).catch((cause) => { if (isCurrent()) setError(translateError(cause)); })
      .finally(() => { if (isCurrent()) { setLoading(false); setRequestedTemplate(""); } });
    return () => { cancelled = true; };
  }, [open, profile, table, requestedTemplate, session]);

  const request = postingTemplateRequest(documentNumber, date, values);
  const missing = !form || !request.document || !request.date
    || form.description.inputs.some((input) => input.required && !request.inputs[input.key]);
  const requestKey = JSON.stringify({ profile, templateId, request });
  // A preview of other values is never shown or posted, not even until the next one arrives.
  const preview = loadedPreview?.request === requestKey ? loadedPreview.preview : null;

  useEffect(() => {
    const sequence = ++previewSequence.current;
    setLoadedPreview(null); setPreviewError("");
    if (!open || !form || missing) { setPreviewing(false); return; }
    setPreviewing(true);
    const timer = window.setTimeout(() => {
      void accountingApi.previewPostingTemplate(profile, templateId, request)
        .then((next) => { if (sequence === previewSequence.current) setLoadedPreview({ request: requestKey, preview: next }); })
        .catch((cause) => { if (sequence === previewSequence.current) setPreviewError(translateError(cause)); })
        .finally(() => { if (sequence === previewSequence.current) setPreviewing(false); });
    }, PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
    // The request is identified by its serialization.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form, missing, profile, requestKey, previewRefresh]);

  async function apply() {
    if (!form || missing || !preview || applying || loading || requestedTemplate || disabled) return;
    const { reviewed } = preview;
    const attempt = operation.current = postingOperation(operation.current, reviewed,
      () => ({ id: crypto.randomUUID(), createdAt: new Date().toISOString() }));
    setApplying(true); setError("");
    try {
      // The posting date itself must be inside the period, or the preview already refused it.
      const dates = form.description.inputs.flatMap((input) => {
        const day = input.kind === "date" ? dayOf(request.inputs[input.key] ?? "") : null;
        return day ? [{ label: input.label, value: day }] : [];
      });
      if (!await confirmDates(profile, dates, () => session?.isCurrent() !== false)) return;
      const applied = await accountingApi.applyPostingTemplate(profile, reviewed, attempt.id, attempt.createdAt);
      operation.current = null;
      setOpen(false);
      await onApplied(applied.insertedIds[0]);
    } catch (cause) {
      setError(translateError(cause));
      // The new rows are only shown. Posting them is another decision.
      if (needsNewPreview(cause)) { setLoadedPreview(null); setPreviewRefresh((count) => count + 1); }
    } finally { setApplying(false); }
  }

  function setValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function inputControl(input: PostingTemplateInput) {
    const value = values[input.key] ?? "";
    const link = form?.links[input.key];
    if (input.kind === "account") return <AccountNumberInput profile={profile} value={value} onChange={(next) => setValue(input.key, next)} />;
    if (input.kind === "record" && link?.linkTargetTable) return <RecordLinkInput profile={profile} targetTable={link.linkTargetTable} displayColumns={link.linkDisplayColumns ?? []}
      selected={!!value} selectedDisplay={displays[input.key] ?? value}
      onClearSelection={() => setValue(input.key, "")}
      onSelect={(id, display) => { setValue(input.key, id); setDisplays((current) => ({ ...current, [input.key]: display.join(" · ") })); }} />;
    if (input.kind === "date") return <Input type="date" value={value} onChange={(event) => setValue(input.key, event.target.value)} />;
    const inputMode = input.kind === "money" || input.kind === "decimal" ? "decimal" : input.kind === "record" ? "numeric" : undefined;
    return <div className="flex items-center gap-2">
      <Input inputMode={inputMode} value={value} onChange={(event) => setValue(input.key, event.target.value)} />
      {input.kind === "money" && form && <span className="text-sm text-muted-foreground">{form.description.currency}</span>}
    </div>;
  }

  if (moduleUnavailable(modules, POSTING_TEMPLATES_MODULE)) return null;
  const lines: LedgerLine[] = preview?.rows.map((row, index) => ({
    key: `${row.lineId}:${index}`,
    account: row.account,
    side: row.side,
    amount: amountOf(row.amount),
    description: Object.entries(row.values).map(([column, value]) => `${column}: ${value}`).join(" · "),
  })) ?? [];

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><Button variant="outline" size="sm" disabled={disabled}>{tr("posting-template-apply")}</Button></DialogTrigger>
    <DialogContent data-dirty={dirty || undefined} data-unsaved-description={discardDescription} className="max-h-[90vh] overflow-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{tr("posting-template-apply")}</DialogTitle><DialogDescription>{tr("posting-template-help", { table })}</DialogDescription></DialogHeader>
      <fieldset disabled={applying || loading || !!requestedTemplate} className="grid gap-3">
        <label className="grid gap-1 text-sm">{tr("posting-template")}
          <Select value={templateId} onValueChange={chooseTemplate} disabled={!templates?.length}>
            <SelectTrigger><SelectValue placeholder={tr(templates && !templates.length ? "posting-template-none" : "posting-template-select")} /></SelectTrigger>
            <SelectContent>{templates?.map((template) => <SelectItem key={template.id} value={template.id}>{template.name}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        {loading && <LoadingStatus label={tr("msg-loading")} />}
        {form && <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm">{tr("posting-template-document")} *
            <Input value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">{tr("posting-template-date")} *
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          {form.description.inputs.map((input) => <label key={input.key} className="grid gap-1 text-sm">
            {input.label}{input.required ? " *" : ""}
            {inputControl(input)}
          </label>)}
        </div>}
      </fieldset>
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {form && <section className="flex min-h-0 flex-col rounded-lg border bg-card text-xs" aria-label={tr("posting-template-preview")}>
        <div className="flex min-h-9 items-center gap-2 border-b bg-muted px-4 py-2 max-sm:flex-wrap max-sm:px-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tr("posting-template-preview")}</h2>
          {preview && <span className="text-muted-foreground">{preview.currency}</span>}
          {preview && <Badge variant="secondary" className="ml-auto text-xs text-success-text">{tr("record-ledger-balanced")}</Badge>}
        </div>
        <div className="p-4 max-sm:p-2">
          {previewError ? <ErrorAlert descriptionClassName="break-words whitespace-pre-wrap text-xs">{previewError}</ErrorAlert>
            : previewing ? <LoadingStatus label={tr("msg-loading")} />
              : <LedgerLineTable lines={lines} emptyLabel={tr(missing ? "posting-template-fill-required" : "gui-no-active-lines")} />}
        </div>
        {preview && !previewing && !previewError && <LedgerTotals totalDebit={amountOf(preview.totalDebit)} totalCredit={amountOf(preview.totalCredit)} />}
      </section>}
      <DialogFooter>
        <Button variant="outline" disabled={applying} onClick={() => changeOpen(false)}>{tr("common-cancel")}</Button>
        <Button disabled={disabled || applying || loading || !!requestedTemplate || missing || !preview || previewing} onClick={() => void apply()}>{tr(applying ? "msg-working" : "posting-template-post")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
