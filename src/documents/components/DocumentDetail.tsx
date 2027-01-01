import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ChevronLeft, ChevronRight, Ellipsis, ExternalLink, FileDown, FilePenLine, FileText, History, Printer } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type DocumentAction, type TextPdfLayout } from "@/documents/api";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { TemplateWarnings } from "@/documents/components/TemplateWarnings";
import { isRendererBusy } from "@/documents/lib/documentOutput";
import { TextPdfLayoutEditor } from "@/documents/components/TextPdfLayoutEditor";
import { DocumentState, documentStatus, documentTitle, readDocument, type DocumentSnapshot, type DocumentSource } from "@/documents/lib/documentSnapshot";
import { invoiceTemplatesFromResponse, templateUpdateRevision } from "@/documents/lib/invoiceTemplates";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { DocumentSources } from "@/documents/components/DocumentSources";
import { activeDraft, documentActions, documentHistory, mayEditDocument, openDocumentView, type DocumentView } from "@/documents/lib/recordDocuments";
import { useDocumentPreview } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { moduleScope } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { PdfViewer, type PdfPrint } from "@/shared/pdf/PdfViewer";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Skeleton } from "@/shared/ui/skeleton";
import { requestConfirm } from "@/shared/utils/confirmService";
import { cn } from "@/shared/utils/utils";
import { canOpenRecord, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";

function revisionLabel(draft: number | null) {
  return draft === null ? tr("record-documents-state-issued") : `${tr("documents-state-draft")} ${draft}`;
}

function VersionHistory({ document, onClose, onSelect }: {
  document: DocumentSnapshot;
  onClose: () => void;
  onSelect: (revision: number) => void;
}) {
  function row(revision: number, label: string) {
    const selected = document.document_revision === revision;
    return (
      <Button
        key={revision}
        variant={selected ? "secondary" : "ghost"}
        size="sm"
        className="w-full justify-start"
        aria-current={selected || undefined}
        onClick={() => {
          onClose();
          if (!selected) onSelect(revision);
        }}
      >
        {label}
      </Button>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[80dvh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{tr("documents-history")}</DialogTitle></DialogHeader>
        {documentHistory(document).map(({ version, revision, draft, drafts, templateVersion }) => (
          <Collapsible key={version} defaultOpen={drafts.some((item) => item.revision === document.document_revision)}>
            <div className="grid grid-cols-[2rem_1fr]">
              {drafts.length > 0 && (
                <CollapsibleTrigger asChild>
                  <Button size="icon-sm" variant="ghost" className="group" aria-label={tr("documents-draft-history", { version: String(version) })}>
                    <ChevronRight className="group-data-[state=open]:rotate-90" />
                  </Button>
                </CollapsibleTrigger>
              )}
              <div className="col-start-2">
                {row(revision, draft === null
                  ? [
                      `v${version}`,
                      templateVersion && tr("documents-template-version", { version: String(templateVersion) }),
                    ].filter(Boolean).join(" · ")
                  : tr("documents-state-draft"))}
              </div>
            </div>
            <CollapsibleContent className="ml-12 border-l pl-1">
              {drafts.map((item) => row(item.revision, revisionLabel(item.draft)))}
            </CollapsibleContent>
          </Collapsible>
        ))}
      </DialogContent>
    </Dialog>
  );
}

export function DocumentDetail({ profile, id, revision, name, onBack, onSelect, onOpened, onChanged, onLock }: {
  profile: string;
  id: string;
  revision?: DocumentView;
  name: (document: DocumentSnapshot) => string;
  onBack: () => void;
  onSelect: (revision?: DocumentView) => void;
  onOpened: (document: DocumentSnapshot) => void;
  onChanged: (view?: DocumentView) => void;
  onLock: (locked: boolean) => void;
}) {
  const nav = useNavigate();
  const ws = useWorkspace();
  const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(profile));
  const [doc, setDoc] = useState<DocumentSnapshot | null>(null);
  const [error, setError] = useState<string | { retry: "issue" | "download" }>("");
  const [changing, setChanging] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [layout, setLayout] = useState<TextPdfLayout | null>(null);
  const [pdfPrinter, setPdfPrinter] = useState<PdfPrint | null>(null);
  const active = useRef(true);
  const { preview, pdf, pdfError, rendering, error: previewError, retryPreview, template, templatePending } = useDocumentPreview(profile, doc);
  const [layoutUpdate, setLayoutUpdate] = useState<{ profile: string; document: DocumentSnapshot; revisionId: string }>();
  const [rawText, setRawText] = useState(false);
  const showText = preview?.kind === "text" && (rawText || !!pdfError);
  const ready = !!preview && !previewError && !rendering;
  const source = doc?.source_records[0];
  const actions = documentActions(doc ?? { issued_versions: [] }, doc?.document_revision ?? 0, Boolean(doc?.archive_entry_id));
  const pinned = revision !== undefined && revision !== "draft";
  const canWork = doc && mayEditDocument(doc, auth.permissions);
  const canEdit = canWork && !pinned;
  const canApplyTemplate = canEdit && actions.applyTemplate;
  const updateRevisionId = canApplyTemplate && layoutUpdate?.document === doc && layoutUpdate?.profile === profile
    ? layoutUpdate.revisionId : undefined;
  const canArchive = modules.configuration?.effective_modules.includes("legal_archive")
    && permitsTable(auth.permissions, profile, "legal_archive", "insert");
  const createLabel = tr(doc?.issue_closure ? "documents-issue-close" : "documents-issue");
  const latestIssue = doc?.issued_versions.at(-1);
  const latestTemplate = latestIssue?.template_version;
  const canRevertTemplate = actions.issue && !!latestTemplate && template && latestTemplate !== template.template_version;

  useEffect(() => {
    onLock(changing);
    return () => onLock(false);
  }, [changing, onLock]);

  useEffect(() => {
    let cancelled = false;
    setLayoutUpdate(undefined);
    if (!template?.template_id || !doc || template.id !== doc.template_revision_id || !canApplyTemplate) return;
    void documentsApi.listEnabledDocumentTemplates(profile).then((response) => {
      const revisionId = templateUpdateRevision(invoiceTemplatesFromResponse(response), template);
      if (!cancelled && revisionId) setLayoutUpdate({ profile, document: doc, revisionId });
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [template, profile, doc, canApplyTemplate]);

  useEffect(() => {
    let cancelled = false;
    active.current = true;
    setDoc(null);
    setError("");
    void openDocumentView<DocumentSnapshot>(
      revision,
      async (revision) => {
        if (cancelled) return null;
        const result = revision === undefined
          ? await documentsApi.getDocument(profile, id)
          : await documentsApi.getDocumentRevision(profile, id, revision);
        return result.document;
      },
      (document) => !cancelled && mayEditDocument(document, auth.permissions),
      async (revision) => (await documentsApi.changeState("refresh_draft", profile, id, revision)).document,
      (cause) => { if (!cancelled) setError(translateError(cause)); },
    ).then((document) => {
      if (cancelled) return;
      if (!document) throw new Error(tr("documents-revision-not-found"));
      setDoc(readDocument(document));
      if (!pinned) onOpened(document);
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; active.current = false; };
  }, [profile, id, revision, auth.permissions, pinned, onOpened]);

  async function changeDocument(action: DocumentAction | "archive") {
    if (!doc || changing) return;
    if (action === "issue" || action === "undo_template_change" || action === "archive") {
      const title = action === "issue" ? createLabel : action === "archive" ? tr("legal-archive-store") : tr("documents-discard");
      const description = action === "issue" ? tr(doc.issue_closure ? "documents-close-warning" : "documents-issue-warning")
        : action === "archive" ? tr("documents-archive-warning", { version: String(doc.document_version) }) : tr("documents-discard-warning");
      if (!await requestConfirm({ title: `${title} · ${documentTitle(doc)}`, description, confirmLabel: title })) return;
    }
    if (!active.current) return;
    setChanging(true);
    setError("");
    try {
      if (action === "archive") {
        if (!actions.archive || !canArchive) return;
        const entry = await legalArchiveApi.archiveStoreDocument(profile, id, doc.document_revision);
        toast.success(tr("legal-archive-stored", { id: entry.id }));
        if (active.current) onChanged(revision);
      } else {
        const { document } = await documentsApi.changeState(
          action, profile, id, doc.document_revision, action === "refresh_draft" ? updateRevisionId : undefined,
          action === "issue" ? doc.issue_closure : undefined,
        );
        if (active.current) onChanged(document?.state === DocumentState.Draft ? "draft" : undefined);
      }
    } catch (cause) {
      if (!active.current) return;
      if (action === "issue" && grpcErrorCode(cause) === ConnectionErrorCode.Aborted) {
        toast.warning(tr("documents-review-again"));
        onChanged("draft");
      } else if (action === "issue" && isRendererBusy(cause)) {
        setError({ retry: "issue" });
      } else {
        setError(translateError(cause));
      }
    } finally {
      setChanging(false);
    }
  }

  function printDocument() {
    if (!actions.output || !ready || !preview) return;
    if (!showText && pdf) {
      void pdfPrinter?.print().catch(() => setError(tr("print-invoice-preview-unavailable")));
      return;
    }
    if (!showText || preview.kind !== "text") return;
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.width = frame.style.height = "0";
    document.body.appendChild(frame);
    const page = frame.contentDocument;
    if (!page || !frame.contentWindow) { frame.remove(); return; }
    const text = page.createElement("pre");
    text.textContent = preview.text;
    page.body.appendChild(text);
    frame.contentWindow.onafterprint = () => frame.remove();
    frame.contentWindow.print();
  }

  async function download(output: "pdf" | "text" | TextPdfLayout = "pdf") {
    if (!doc || !actions.output || !ready || !preview || preview.kind === "draft" || !preview.bytes) return;
    if (output === "pdf" && !pdf) return;
    setChanging(true);
    setError("");
    try {
      const text = output === "text";
      const extension = text ? "txt" : "pdf";
      const file = `${invoiceFileStem("invoice", id, doc.data_json)}.${extension}`;
      const path = await save({ defaultPath: file, filters: [{ name: text ? "Text" : "PDF", extensions: [extension] }] });
      if (!path) return;
      if (preview.kind === "text" && typeof output === "object") {
        const { pdf, pages } = await documentsApi.previewDocumentPdf(profile, doc, output);
        if (pages > 1) toast.warning(tr("text-pdf-overflow", { pages: String(pages) }));
        await writeFile(path, pdf);
        setLayout(null);
      } else await writeFile(path, output === "pdf" && pdf ? pdf.bytes : preview.bytes);
    } catch (cause) {
      setError(isRendererBusy(cause) ? { retry: "download" } : translateError(cause));
    } finally {
      setChanging(false);
    }
  }

  async function openCurrentSource({ profile_name: owner, table_name: table, record_id: record }: DocumentSource) {
    if (!canOpenRecord(owner, table, record)) {
      setError(tr("documents-source-record-invalid"));
      return;
    }
    if (await openInProfile(owner, () => ws.openExactRecord(owner, table, record))) nav("/record");
  }

  return (
    <section className="@container/detail min-w-0 rounded-xl border bg-card">
      <div className="sticky top-0 z-10 space-y-2 rounded-t-xl border-b bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="ghost" aria-label={tr("nav-documents")} title={tr("nav-documents")} disabled={changing} onClick={onBack}><ChevronLeft /></Button>
          {doc && <>
            <div className="min-w-0 flex-1 basis-32">
              <h2 className="truncate font-semibold">{documentTitle(doc)}</h2>
              <p className="truncate text-xs text-muted-foreground" title={name(doc)}>{name(doc)}</p>
              {template && <p className="truncate text-xs text-muted-foreground">{template.template_name} · {template.template_version
                ? tr("documents-template-version", { version: String(template.template_version) }) : tr("template-workspace-unissued")}</p>}
            </div>
            <DocumentStatus state={documentStatus(doc)} archiveEntryId={doc.archive_entry_id} expanded />
            {actions.historical && <span className="text-xs text-muted-foreground">{tr(actions.output ? "documents-previous-version" : "documents-earlier-draft")}</span>}
          </>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
            {canEdit && actions.issue && (
              <Button size="sm" disabled={changing || !ready || (!!template?.pdf_layout && !pdf)} onClick={() => void changeDocument("issue")}>{createLabel}</Button>
            )}
            {actions.output && <>
              <Button size="sm" disabled={changing || !ready || (!showText && (!pdf || !pdfPrinter))} onClick={printDocument}>
                <Printer />{tr(showText ? "documents-workspace-print-text" : "nav-print")}
              </Button>
              <Button size="sm" variant="outline" disabled={changing || !ready || !pdf} onClick={() => void download()}><FileDown />{tr("print-invoice-save-pdf")}</Button>
            </>}
            {preview?.kind === "text" && !pdfError && <Button size="sm" variant="outline" disabled={changing}
              onClick={() => setRawText(value => !value)}>{tr(showText ? "print-invoice-preview-pdf" : "print-invoice-preview-text")}</Button>}
            {(actions.openDraft || (pinned && actions.issue)) && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect("draft")}>
              <FilePenLine />{tr("documents-open-draft")}
            </Button>}
            {canWork && pinned && actions.output && actions.applyTemplate && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect("draft")}>
              <FilePenLine />{tr("documents-workspace-working")}
            </Button>}
            {actions.openIssued && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect(activeDraft(doc) ? latestIssue?.issued_revision : undefined)}>
              {tr("documents-latest")}
            </Button>}
            {updateRevisionId && <Button size="sm" variant="outline" disabled={changing} onClick={() => void changeDocument("refresh_draft")}>
              <FileText />{tr("documents-apply-template")}
            </Button>}
            {doc && <DocumentSources profile={profile} document={doc} template={template} templatePending={templatePending} disabled={changing} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={changing}><Ellipsis />{tr("gui-more")}</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {actions.output && preview?.kind === "text" && (
                  <DropdownMenuItem disabled={!ready} onSelect={() => void download("text")}>
                    <FileDown />{tr("print-invoice-save-text")}
                  </DropdownMenuItem>
                )}
                {actions.output && preview?.kind === "text" && (
                  // Wait for the page setup saved with the template.
                  <DropdownMenuItem disabled={!ready || templatePending} onSelect={() => setLayout(template?.pdf_layout ?? DEFAULT_TEXT_PDF_LAYOUT)}>
                    <FileText />{tr("documents-generate-pdf")}
                  </DropdownMenuItem>
                )}
                {doc && <DropdownMenuItem onSelect={() => setHistoryOpen(true)}><History />{tr("documents-history")}</DropdownMenuItem>}
                {source && <DropdownMenuItem onSelect={() => void openCurrentSource(source)}><ExternalLink />{tr("documents-open-current-row")}</DropdownMenuItem>}
                {canEdit && canRevertTemplate && <DropdownMenuItem onSelect={() => void changeDocument("undo_template_change")}>{tr("documents-discard")}</DropdownMenuItem>}
                {actions.archive && canArchive && <DropdownMenuItem onSelect={() => void changeDocument("archive")}><Archive />{tr("legal-archive-store")}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
        </div>
      </div>
      {doc && historyOpen && <VersionHistory document={doc} onClose={() => setHistoryOpen(false)}
        onSelect={(revision) => onSelect(revision === activeDraft(doc) ? "draft" : revision)} />}
      {changing && !layout && <LoadingStatus label={tr("common-loading")} />}
      {error && !layout && (typeof error === "string" ? <ErrorAlert>{error}</ErrorAlert>
        : error.retry === "issue" && canEdit && actions.issue && <PdfRetry onRetry={() => void changeDocument("issue")} />)}
      {retryPreview ? <PdfRetry onRetry={retryPreview} /> : (previewError || pdfError) && <ErrorAlert>{previewError || pdfError}</ErrorAlert>}
      {preview?.kind === "text" && !templatePending && !template && <FeedbackAlert tone="warning">{tr("documents-template-version-missing")}</FeedbackAlert>}
      {preview?.kind === "text" && pdf && pdf.pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(pdf.pages) })}</FeedbackAlert>}
      {preview?.kind === "draft" && <TemplateWarnings warnings={preview.warnings} />}
      <div className="relative min-w-0 rounded-b-xl bg-muted" aria-busy={rendering}>
          {(!doc && !error || rendering || preview?.kind === "text" && !showText && !pdf) && <Skeleton className="h-[50dvh]" />}
          <div className={cn("max-h-[max(22rem,calc(100dvh-20rem))] space-y-3 overflow-auto p-3", !ready && "opacity-50")}>
            {preview?.kind === "draft" && <PdfViewer url={preview.url} title={tr("record-documents-preview")} allowOutput={false}
              className="h-[max(21rem,calc(100dvh-22rem))] w-full" />}
            {showText && <pre className="w-max min-w-full rounded-md border bg-background p-4 text-xs">{preview.text}</pre>}
            {pdf && !showText && (
              <PdfViewer url={pdf.url} title={tr("record-documents-preview")} allowOutput={actions.output}
                onSave={actions.output ? () => download() : undefined} onPrintReady={setPdfPrinter}
                className="h-[max(21rem,calc(100dvh-22rem))] w-full" />
            )}
          </div>
      </div>
      {doc && layout && preview?.kind === "text" && <Dialog open onOpenChange={(open) => { if (!open && !changing) { setLayout(null); setError(""); } }}>
        <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{tr("documents-generate-pdf")}</DialogTitle></DialogHeader>
          {changing && <LoadingStatus label={tr("common-loading")} />}
          {error && (typeof error === "string" ? <ErrorAlert>{error}</ErrorAlert> : <PdfRetry onRetry={() => void download(layout)} />)}
          {!template && <FeedbackAlert tone="warning">{tr("documents-template-version-missing")}</FeedbackAlert>}
          <TextPdfLayoutEditor profile={profile} document={doc} text={preview.text} layout={layout} onChange={(update) => setLayout(update(layout))} disabled={changing} />
          <Button disabled={changing} onClick={() => void download(layout)}><FileDown />{tr("print-invoice-save-pdf")}</Button>
        </DialogContent>
      </Dialog>}
    </section>
  );
}
