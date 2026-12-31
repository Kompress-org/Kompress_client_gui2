import { useImperativeHandle, useRef, useState } from "react";
import { save as pickTarget } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { ChevronLeft, FileDown } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/store";
import { DEFAULT_TEXT_PDF_LAYOUT, type TextPdfLayout } from "@/documents/api";
import { saveTemplate } from "@/documents/add_template/saveTemplate";
import { TemplateAdvanced } from "@/documents/add_template/TemplateAdvanced";
import { useTemplateSetup } from "@/documents/add_template/useTemplateSetup";
import { handoffInvoice, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { validLayout } from "@/documents/textEditor/pageFit";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import type { WorkspaceSession } from "@/workspace/workspaceCache";
import type { TemplateLeaveRef } from "./DocumentTemplatesSection";
import { TextTemplateEditor } from "./TextTemplateEditor";

const layoutKeys = Object.keys(DEFAULT_TEXT_PDF_LAYOUT) as (keyof TextPdfLayout)[];

/** Name, text and Save. The connections of the text are in the same Advanced section as in the form. */
export function TextTemplateWorkspace({ template, handoff, profile, session, beforeLeave, onClose, onSaved }: {
  template?: InvoiceTemplateSummary;
  /** The address eFaktúra opened, with the invoice to preview. */
  handoff?: URLSearchParams;
  profile: string;
  session: WorkspaceSession;
  beforeLeave: TemplateLeaveRef;
  onClose: () => void;
  onSaved: (name: string) => Promise<void>;
}) {
  const permissions = useAuth(auth => auth.permissions);
  const [initial] = useState<TextPdfLayout>({ ...DEFAULT_TEXT_PDF_LAYOUT, ...template?.pdfLayout });
  const [name, setName] = useState(template?.templateName ?? "");
  const [source, setSource] = useState(template?.sourceCode ?? "");
  const [layout, setLayout] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const setup = useTemplateSetup({ format: "text", source, profile, name, layout, template });
  const { state, tables } = setup;
  const reads = state?.plan.reads;
  // A half written placeholder has no tables, so the suggestions go on with the last ones.
  const last = useRef(state);
  if (state) last.current = state;
  const { active, plan } = last.current ?? {};
  // The columns of a template that created its own tables stay on the server, so only examples can be shown.
  const created = !!active && !active.existingTables;
  const guard = useGuardedAction(session, profile, name, source, layout);
  const dirty = name !== (template?.templateName ?? "") || source !== (template?.sourceCode ?? "") || setup.edited
    || layoutKeys.some(key => layout[key] !== initial[key]);
  const discard = tr("template-draft-discard", { name: name.trim() || tr("nav-new-document-template"), profile });
  // The editor stays once it is open, also while the text can not be read for a moment.
  const opened = useRef(false);
  opened.current ||= !!tables && (!source || !!state || !!setup.error);

  function leave(done: () => void) {
    if (busy) return;
    void guard(null, async current => {
      if (await confirmUnsavedChanges(dirty, discard) && current()) done();
    });
  }
  useImperativeHandle(beforeLeave, () => leave);

  async function save(isCurrent: () => boolean) {
    const current = () => isCurrent() && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    setBusy(true); setError("");
    try {
      if (await saveTemplate(setup.form, { session, permissions, isCurrent: current, seen: setup.seen, looked: true }) !== "saved" || !current()) return;
      useWorkspace.getState().bumpSchemaRevision();
      await onSaved(setup.form.name);
    } catch (cause) {
      if (current()) { setError(translateError(cause)); setup.retry(); }
    } finally { setBusy(false); }
  }

  async function exportSource(current: () => boolean) {
    const stem = name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 100) || "template";
    try {
      const path = await pickTarget({ defaultPath: `${stem}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] });
      if (!path || !current()) return;
      await writeTextFile(path, source);
      if (current()) toast.success(tr("template-workspace-exported"));
    } catch (cause) {
      if (current()) setError(translateError(cause));
    }
  }

  return <div className="min-w-0 space-y-3" data-dirty={dirty || undefined} data-unsaved-description={discard}>
    <div className="flex flex-wrap items-end gap-2">
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => leave(onClose)}>
        <ChevronLeft />{tr("nav-document-templates")}
      </Button>
      <div className="min-w-0 flex-1 basis-52 space-y-1">
        <Label htmlFor="text-template-name">{tr("invoice-template-name-placeholder")}</Label>
        <Input id="text-template-name" value={name} disabled={busy} readOnly={!!template} onChange={event => setName(event.target.value)} />
      </div>
      <Button size="sm" variant="ghost" disabled={busy || !source} onClick={() => void guard(null, exportSource)}>
        <FileDown />{tr("template-workspace-export")}
      </Button>
      <Button disabled={busy || !dirty || !name.trim() || !setup.ready || !validLayout(layout)} onClick={() => void guard(null, save)}>{tr("common-save")}</Button>
    </div>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {setup.failed && <Button variant="outline" size="sm" disabled={busy} onClick={setup.retry}>{tr("common-retry")}</Button>}
    <p className="h-5 truncate text-sm text-warning-text" title={setup.error}>{setup.error}</p>
    {!opened.current || !tables ? !setup.error && <p className="text-sm text-muted-foreground">{tr("common-loading")}</p>
      : <TextTemplateEditor value={source} profile={profile} tables={tables} reads={reads} attachment={plan?.reads?.existingTables ?? active?.existingTables}
        onChange={setSource} disabled={busy} layout={layout} onLayoutChange={setLayout} rootTable={plan?.root || undefined}
        initialRecordId={handoff && template && handoffInvoice(handoff, profile, template, tables)}
        allowMapping={!setup.form.local} sampleOnly={created} />}
    <TemplateAdvanced setup={setup} disabled={busy} />
  </div>;
}
