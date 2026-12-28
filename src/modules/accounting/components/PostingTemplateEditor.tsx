import { useEffect, useState } from "react";
import { recordsApi } from "@/records/api";
import { translate as tr, translateError } from "@/i18n";
import { useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { moduleScope, POSTING_TEMPLATES_MODULE } from "@/modules/shared/modules";
import { POSTING_TEMPLATES_TABLE, postingTemplatesFromHits, type PostingSide, type PostingTemplateSummary } from "@/modules/accounting/lib/postingTemplates";
import { blankEditorTemplate, editorIssue, emptyEditorLine, type EditorAmount, type EditorLine, type EditorTemplate } from "@/modules/accounting/lib/postingTemplateEditor";
import { createTemplate, loadEditableTemplate } from "@/modules/accounting/lib/postingTemplateRecords";
import { postingTemplateEdited, watchTemplateCopy } from "@/modules/accounting/lib/postingTemplateDraft";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { AccountNumberInput } from "@/records/components/AccountNumberInput";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

const BLANK = "blank";
const SIDES: PostingSide[] = ["debit", "credit"];
const AMOUNT_KINDS: EditorAmount["kind"][] = ["input", "rate", "rest"];

export function PostingTemplateEditor({ profile, table, disabled, onSaved }: {
  profile: string;
  table: string;
  disabled: boolean;
  onSaved: () => void;
}) {
  const session = useWorkspaceSession();
  const modules = useModuleConfiguration(moduleScope(profile));
  const [open, setOpen] = useState(false);
  const [tableId, setTableId] = useState("");
  const [sources, setSources] = useState<PostingTemplateSummary[]>([]);
  const [source, setSource] = useState(BLANK);
  const [requestedSource, setRequestedSource] = useState<{ id: string; isCurrent: () => boolean }>();
  const [template, setTemplate] = useState<EditorTemplate>(blankEditorTemplate);
  const [initial, setInitial] = useState(template);
  const [advanced, setAdvanced] = useState(false);
  const [loadingSources, setLoadingSources] = useState(false);
  const loading = loadingSources || !!requestedSource;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const confirm = useConfirm();
  const guard = useActionGuard(session, profile, table, open, source, template);
  const dirty = open && postingTemplateEdited(initial, template);
  const name = template.name.trim() || sources.find((candidate) => candidate.id === source)?.name || tr("posting-template-new");
  const discardDescription = dirty ? tr("template-draft-discard", { name, profile }) : undefined;

  useEffect(() => dirty ? registerUnsavedDiscardHandler(() => setOpen(false)) : undefined, [dirty]);

  useEffect(() => {
    if (!open || !session) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    setLoadingSources(true); setError(""); setTableId(""); setSources([]); setRequestedSource(undefined);
    void (async () => {
      const catalog = await session.tableCatalog(profile).fetch();
      if (!isCurrent()) return;
      const target = catalog.find((candidate) => candidate.name === table);
      if (!target) throw new Error(`Table ${table} is not in the catalog`);
      const response = await recordsApi.searchTableByColumn(profile, POSTING_TEMPLATES_TABLE, "target_table_id", String(target.id), 200);
      return { id: String(target.id), templates: postingTemplatesFromHits(response.hits ?? []) };
    })().then((result) => { if (result && isCurrent()) { setTableId(result.id); setSources(result.templates); } })
      .catch((cause) => { if (isCurrent()) setError(translateError(cause)); })
      .finally(() => { if (isCurrent()) setLoadingSources(false); });
    return () => { cancelled = true; };
  }, [session, open, profile, table]);

  function startDraft(next: string, draft: EditorTemplate) {
    setSource(next); setTemplate(draft); setInitial(draft); setAdvanced(false); setError("");
  }

  function changeOpen(next: boolean) {
    if (saving || open === next) return;
    if (next) { setRequestedSource(undefined); startDraft(BLANK, blankEditorTemplate()); setOpen(true); return; }
    void guard(async (isCurrent) => {
      if (await confirmUnsavedChanges(dirty, discardDescription) && isCurrent()) setOpen(false);
    });
  }

  function chooseSource(next: string) {
    if (next === source || saving || loading) return;
    const replacement = next === BLANK ? tr("posting-template-copy-none") : sources.find((candidate) => candidate.id === next)?.name;
    if (!replacement) return;
    void guard(async (isCurrent) => {
      if (dirty && !await confirm({
        title: tr("gui-discard-unsaved-changes"),
        description: tr("template-draft-replace", { name, replacement }),
        confirmLabel: tr("template-draft-replace-label"), destructive: true,
      })) return;
      if (!isCurrent() || !session?.isCurrent()) return;
      if (next === BLANK) { startDraft(BLANK, blankEditorTemplate()); return; }
      setRequestedSource({ id: next, isCurrent });
    });
  }

  // Only the discard decision holds the guard. Closing the editor ignores late results.
  useEffect(() => {
    if (!open || !requestedSource?.isCurrent() || !session?.isCurrent()) return;
    setError(""); setAdvanced(false);
    return watchTemplateCopy(loadEditableTemplate(profile, requestedSource.id), result => {
      setRequestedSource(current => current === requestedSource ? undefined : current);
      if (!requestedSource.isCurrent() || !session.isCurrent()) return;
      if ("error" in result) setError(translateError(result.error));
      else if (result.copy) startDraft(requestedSource.id, { ...result.copy, name: "" });
      else setAdvanced(true);
    });
  }, [open, profile, table, session, requestedSource]);

  function changeLine(index: number, change: Partial<EditorLine>) {
    setTemplate((current) => ({ ...current, lines: current.lines.map((line, position) => position === index ? { ...line, ...change } : line) }));
  }

  function changeAmountKind(index: number, kind: EditorAmount["kind"]) {
    changeLine(index, { amount: kind === "rate" ? { kind, rate: "" } : { kind } });
  }

  async function save() {
    if (saving || editorIssue(template)) return;
    setSaving(true); setError("");
    try {
      await createTemplate(profile, tableId, template, tr("posting-template-amount-label"));
      setOpen(false);
      onSaved();
    } catch (cause) { setError(translateError(cause)); } finally { setSaving(false); }
  }

  if (!session || moduleUnavailable(modules, POSTING_TEMPLATES_MODULE)) return null;
  const issue = editorIssue(template);

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild><Button variant="outline" size="sm" disabled={disabled}>{tr("posting-template-new")}</Button></DialogTrigger>
    <DialogContent data-dirty={dirty || undefined} data-unsaved-description={discardDescription} className="max-h-[90vh] overflow-auto sm:max-w-3xl">
      <DialogHeader><DialogTitle>{tr("posting-template-new")}</DialogTitle><DialogDescription>{tr("posting-template-new-help", { table })}</DialogDescription></DialogHeader>
      <fieldset disabled={saving || loading} className="grid gap-3">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm">{tr("posting-template-name")} *
            <Input value={template.name} onChange={(event) => setTemplate((current) => ({ ...current, name: event.target.value }))} />
          </label>
          <label className="grid gap-1 text-sm">{tr("posting-template-copy-from")}
            <Select value={source} onValueChange={chooseSource}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={BLANK}>{tr("posting-template-copy-none")}</SelectItem>
                {sources.map((candidate) => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
        </div>
        {loading && <LoadingStatus label={tr("msg-loading")} />}
        {advanced && <ErrorAlert>{tr("posting-template-advanced")}</ErrorAlert>}
        <div className="grid gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{tr("posting-template-lines")}</h3>
          {template.lines.map((line, index) => <div key={index} className="grid items-end gap-2 max-md:rounded-md max-md:border max-md:p-2 md:grid-cols-[minmax(0,2fr)_8rem_minmax(0,2fr)_auto]">
            <label className="grid gap-1 text-sm">{index === 0 ? tr("posting-template-account") : <span className="md:sr-only">{tr("posting-template-account")}</span>}
              <AccountNumberInput profile={profile} value={line.account} onChange={(account) => changeLine(index, { account })} />
            </label>
            <label className="grid gap-1 text-sm">{index === 0 ? tr("posting-template-side") : <span className="md:sr-only">{tr("posting-template-side")}</span>}
              <Select value={line.side} onValueChange={(side) => changeLine(index, { side: side as PostingSide })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{SIDES.map((side) => <SelectItem key={side} value={side}>{tr(`posting-template-side-${side}`)}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <div className="grid gap-1 text-sm">{index === 0 ? tr("posting-template-amount") : <span className="md:sr-only">{tr("posting-template-amount")}</span>}
              <div className="flex items-center gap-2 max-md:[&>button]:flex-1">
                <Select value={line.amount.kind} onValueChange={(kind) => changeAmountKind(index, kind as EditorAmount["kind"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{AMOUNT_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{tr(`posting-template-amount-${kind}`)}</SelectItem>)}</SelectContent>
                </Select>
                {line.amount.kind === "rate" && <Input inputMode="decimal" className="w-24" aria-label={tr("posting-template-rate")} placeholder={tr("posting-template-rate")}
                  value={line.amount.rate} onChange={(event) => changeLine(index, { amount: { kind: "rate", rate: event.target.value } })} />}
              </div>
            </div>
            <Button variant="ghost" size="sm" className="max-md:justify-self-end" aria-label={tr("posting-template-remove-line")} disabled={template.lines.length <= 2}
              onClick={() => setTemplate((current) => ({ ...current, lines: current.lines.filter((_, position) => position !== index) }))}>×</Button>
          </div>)}
          <div><Button variant="outline" size="sm" onClick={() => setTemplate((current) => ({ ...current, lines: [...current.lines, emptyEditorLine("debit")] }))}>{tr("posting-template-add-line")}</Button></div>
        </div>
      </fieldset>
      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
      {issue && <p className="text-xs text-muted-foreground">{tr(issue)}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={() => changeOpen(false)}>{tr("common-cancel")}</Button>
        <Button disabled={saving || loading || !tableId || !!issue} onClick={() => void save()}>{tr(saving ? "msg-working" : "posting-template-save")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
