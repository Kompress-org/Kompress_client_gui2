import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ChevronLeft, ChevronRight, Ellipsis, ExternalLink, FileDown, FilePenLine, FileText, History, Printer, ReceiptText } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import { permitsTable, type Permission } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type DocumentAction, type TextPdfLayout } from "@/documents/api";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { TextPdfLayoutEditor } from "@/documents/components/TextPdfLayoutEditor";
import { DocumentState, documentStatus, documentTitle, readDocument, type DocumentSnapshot, type DocumentSource } from "@/documents/lib/documentSnapshot";
import { invoiceTemplatesFromResponse, templateUpdateVersion } from "@/documents/lib/invoiceTemplates";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { DocumentSources } from "@/documents/components/DocumentSources";
import { activeDraft, documentActions, documentHistory, openDocumentView, type DocumentView } from "@/documents/lib/recordDocuments";
import { useTextPdf } from "@/documents/useTextPdf";
import { useInvoiceSource } from "@/modules/einvoicing/prepared/useInvoiceSource";
import { useDocumentPreview } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { moduleScope } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { DraftFullscreen } from "@/shared/pdf/DraftFullscreen";
import { PdfViewer, type PdfPrint } from "@/shared/pdf/PdfViewer";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Skeleton } from "@/shared/ui/skeleton";
import { requestConfirm } from "@/shared/utils/confirmService";
import { cn } from "@/shared/utils/utils";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";

function mayEditDocument(document: DocumentSnapshot, permissions: Permission[], profile: string) {
  const root = document.source_records[0];
  return !!root && permitsTable(permissions, root.profile_name || profile, root.table_name, "update");
}

function revisionLabel(draft: number | null) {
  return draft === null ? tr("record-documents-state-finalized") : `${tr("documents-state-draft")} ${draft}`;
}

function VersionHistory({ document, onClose, onSelect }: {
  document: DocumentSnapshot;
  onClose: () => void;
  onSelect: (revision: number) => void;
}) {
  function row(revision: number, label: string) {
    const selected = document.version_number === revision;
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
        {documentHistory(document.history).map(({ version, revision, draft, drafts, recordVersion, templateVersion }) => (
          <Collapsible key={version} defaultOpen={drafts.some((item) => item.revision === document.version_number)}>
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
                      recordVersion && tr("documents-record-version", { version: recordVersion }),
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
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [layout, setLayout] = useState<TextPdfLayout | null>(null);
  const [pdfPrinter, setPdfPrinter] = useState<PdfPrint | null>(null);
  const active = useRef(true);
  const { preview, rendering, error: previewError, template, templatePending } = useDocumentPreview(profile, doc);
  const [layoutUpdate, setLayoutUpdate] = useState<{ profile: string; document: DocumentSnapshot; versionId: string }>();
  const [rawText, setRawText] = useState(false);
  const textPdf = useTextPdf(preview?.kind === "text" && !templatePending ? preview.text : undefined, template?.pdf_layout ?? null);
  const pdf = preview?.kind === "pdf" ? preview : textPdf?.file;
  const showText = preview?.kind === "text" && (rawText || !!textPdf?.error);
  const ready = !!preview && !previewError && !rendering;
  const source = doc?.source_records[0];
  const invoice = useInvoiceSource(source?.profile_name || profile, source?.table_name ?? "", source?.record_id ?? "");
  const actions = documentActions(doc?.history ?? [], doc?.version_number ?? 0, Boolean(doc?.archive_entry_id));
  const pinned = revision !== undefined && revision !== "draft";
  const canWork = doc && !invoice.pending && !invoice.route && source?.profile_name === profile && mayEditDocument(doc, auth.permissions, profile);
  const canEdit = canWork && !pinned;
  const canApplyTemplate = canEdit && actions.applyTemplate;
  const updateVersionId = canApplyTemplate && layoutUpdate?.document === doc && layoutUpdate?.profile === profile
    ? layoutUpdate.versionId : undefined;
  const canArchive = modules.configuration?.effective_modules.includes("legal_archive")
    && permitsTable(auth.permissions, profile, "legal_archive", "insert");
  const createLabel = tr(doc?.issue_closure ? "documents-finalize-close" : "documents-finalize");
  const latestIssue = doc?.history.filter((item) => item.finalized).at(-1);
  const latestTemplate = latestIssue?.template_version;
  const canRevertTemplate = actions.issue && !!latestTemplate && template && latestTemplate !== template.version;

  useEffect(() => {
    onLock(changing);
    return () => onLock(false);
  }, [changing, onLock]);

  useEffect(() => {
    let cancelled = false;
    setLayoutUpdate(undefined);
    if (!template?.template_id || !doc || template.id !== doc.template_version_id || !canApplyTemplate) return;
    void documentsApi.listEnabledDocumentTemplates(profile).then((response) => {
      const versionId = templateUpdateVersion(invoiceTemplatesFromResponse(response), template);
      if (!cancelled && versionId) setLayoutUpdate({ profile, document: doc, versionId });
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
      async (version) => {
        if (cancelled) return null;
        const result = version === undefined
          ? await documentsApi.getDocument(profile, id)
          : await documentsApi.getDocumentVersion(profile, id, version);
        return result.document;
      },
      (document) => !cancelled && document.source_records[0]?.profile_name === profile && mayEditDocument(document, auth.permissions, profile),
      async (version) => (await documentsApi.changeState("refresh_draft", profile, id, version)).document,
      (cause) => { if (!cancelled) setError(translateError(cause)); },
    ).then((document) => {
      if (cancelled) return;
      if (!document) throw new Error(tr("documents-snapshot-not-found"));
      setDoc(readDocument(document));
      if (!pinned) onOpened(document);
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; active.current = false; };
  }, [profile, id, revision, auth.permissions, pinned, onOpened]);

  async function changeDocument(action: DocumentAction | "archive") {
    if (!doc || changing) return;
    if (action === "finalize" || action === "discard_draft" || action === "archive") {
      const title = action === "finalize" ? createLabel : action === "archive" ? tr("legal-archive-store") : tr("documents-discard");
      const description = action === "finalize" ? tr(doc.issue_closure ? "documents-close-warning" : "documents-finalize-warning")
        : action === "archive" ? tr("documents-archive-warning", { version: String(doc.document_version) }) : tr("documents-discard-warning");
      if (!await requestConfirm({ title: `${title} · ${documentTitle(doc)}`, description, confirmLabel: title })) return;
    }
    if (!active.current) return;
    setChanging(true);
    setError("");
    try {
      if (action === "archive") {
        if (!actions.archive || !canArchive) return;
        const entry = await legalArchiveApi.archiveStoreDocument(profile, id, doc.version_number);
        toast.success(tr("legal-archive-stored", { id: String(entry.id) }));
        if (active.current) onChanged(revision);
      } else {
        const { document } = await documentsApi.changeState(
          action, profile, id, doc.version_number, action === "refresh_draft" ? updateVersionId : undefined,
          action === "finalize" ? doc.issue_closure : undefined,
        );
        if (active.current) onChanged(document?.state === DocumentState.Draft ? "draft" : undefined);
      }
    } catch (cause) {
      if (!active.current) return;
      if (action === "finalize" && grpcErrorCode(cause) === ConnectionErrorCode.Aborted) {
        toast.warning(tr("documents-review-again"));
        onChanged("draft");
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
        const { pdf, pages } = await documentsApi.renderTextPdf(preview.text, output);
        if (pages > 1) toast.warning(tr("text-pdf-overflow", { pages: String(pages) }));
        await writeFile(path, Uint8Array.from(pdf));
        setLayout(null);
      } else await writeFile(path, output === "pdf" && pdf ? pdf.bytes : preview.bytes);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setChanging(false);
    }
  }

  function openCurrentSource(record: DocumentSource) {
    if (!ws.openExactRecord(record.profile_name, record.table_name, record.record_id)) {
      setError(tr("documents-source-record-invalid"));
      return;
    }
    nav("/record");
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
              {template && <p className="truncate text-xs text-muted-foreground">{template.template_name} · {template.version
                ? tr("documents-template-version", { version: String(template.version) }) : tr("template-workspace-unissued")}</p>}
            </div>
            <DocumentStatus state={documentStatus(doc)} archiveEntryId={doc.archive_entry_id} expanded />
            {actions.historical && <span className="text-xs text-muted-foreground">{tr("documents-previous-version")}</span>}
          </>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
            {actions.issue && invoice.route && <Button size="sm" disabled={changing} onClick={() => nav(invoice.route!)}>
              <ReceiptText />{tr("documents-workspace-review-invoice")}
            </Button>}
            {actions.issue && invoice.browse && <Button size="sm" variant="outline" disabled={changing} onClick={() => nav(invoice.browse!)}>
              <ReceiptText />{tr("documents-workspace-invoices")}
            </Button>}
            {canEdit && actions.issue && (
              <Button size="sm" disabled={changing || !ready} onClick={() => void changeDocument("finalize")}>{createLabel}</Button>
            )}
            {actions.output && <>
              <Button size="sm" disabled={changing || !ready || (!showText && (!pdf || !pdfPrinter))} onClick={printDocument}>
                <Printer />{tr(showText ? "documents-workspace-print-text" : "nav-print")}
              </Button>
              <Button size="sm" variant="outline" disabled={changing || !ready || !pdf} onClick={() => void download()}><FileDown />{tr("print-invoice-save-pdf")}</Button>
            </>}
            {preview?.kind === "text" && !textPdf?.error && <Button size="sm" variant="outline" disabled={changing}
              onClick={() => setRawText(value => !value)}>{tr(showText ? "print-invoice-preview-pdf" : "print-invoice-preview-text")}</Button>}
            {(actions.openDraft || (pinned && actions.issue)) && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect("draft")}>
              <FilePenLine />{tr("documents-open-draft")}
            </Button>}
            {canWork && pinned && actions.output && actions.applyTemplate && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect("draft")}>
              <FilePenLine />{tr("documents-workspace-working")}
            </Button>}
            {actions.openIssued && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect(activeDraft(doc?.history) ? latestIssue?.last_revision : undefined)}>
              {tr("documents-latest")}
            </Button>}
            {updateVersionId && <Button size="sm" variant="outline" disabled={changing} onClick={() => void changeDocument("refresh_draft")}>
              <FileText />{tr("documents-apply-template")}
            </Button>}
            {doc && <DocumentSources profile={profile} document={doc} template={template} templatePending={templatePending} disabled={changing} />}
            {preview?.kind === "draft" && <DraftFullscreen pages={preview.pages} />}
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
                {source && <DropdownMenuItem onSelect={() => openCurrentSource(source)}><ExternalLink />{tr("documents-open-current-row")}</DropdownMenuItem>}
                {canEdit && canRevertTemplate && <DropdownMenuItem onSelect={() => void changeDocument("discard_draft")}>{tr("documents-discard")}</DropdownMenuItem>}
                {actions.archive && canArchive && <DropdownMenuItem onSelect={() => void changeDocument("archive")}><Archive />{tr("legal-archive-store")}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
        </div>
      </div>
      {doc && historyOpen && <VersionHistory document={doc} onClose={() => setHistoryOpen(false)}
        onSelect={(version) => onSelect(version === activeDraft(doc.history) ? "draft" : version)} />}
      {error && !layout && <ErrorAlert>{error}</ErrorAlert>}
      {previewError && <ErrorAlert>{previewError}</ErrorAlert>}
      {textPdf?.error && <ErrorAlert>{textPdf.error}</ErrorAlert>}
      {preview?.kind === "text" && !templatePending && !template && <FeedbackAlert tone="warning">{tr("documents-template-version-missing")}</FeedbackAlert>}
      {textPdf?.file && textPdf.file.pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(textPdf.file.pages) })}</FeedbackAlert>}
      <div className="relative min-w-0 rounded-b-xl bg-muted" aria-busy={rendering}>
          {(!doc && !error || rendering || preview?.kind === "text" && !showText && !pdf) && <Skeleton className="h-[50dvh]" />}
          <div className={cn("max-h-[max(22rem,calc(100dvh-20rem))] space-y-3 overflow-auto p-3", !ready && "opacity-50")}>
            {preview?.kind === "draft" && preview.pages.map((url) => <img key={url} src={url} className="mx-auto max-w-full border shadow-sm" alt={tr("record-documents-preview")} />)}
            {showText && <pre className="w-max min-w-full rounded-md border bg-background p-4 text-xs">{preview.text}</pre>}
            {pdf && !showText && (
              <PdfViewer url={pdf.url} title={tr("record-documents-preview")} allowOutput={actions.output}
                onSave={actions.output ? () => download() : undefined} onPrintReady={setPdfPrinter}
                className="h-[max(21rem,calc(100dvh-22rem))] w-full" />
            )}
          </div>
      </div>
      {layout && preview?.kind === "text" && <Dialog open onOpenChange={(open) => { if (!open && !changing) setLayout(null); }}>
        <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{tr("documents-generate-pdf")}</DialogTitle></DialogHeader>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          {!template && <FeedbackAlert tone="warning">{tr("documents-template-version-missing")}</FeedbackAlert>}
          <TextPdfLayoutEditor text={preview.text} layout={layout} onChange={(update) => setLayout(update(layout))} disabled={changing} />
          <Button disabled={changing} onClick={() => void download(layout)}><FileDown />{tr("print-invoice-save-pdf")}</Button>
        </DialogContent>
      </Dialog>}
    </section>
  );
}
