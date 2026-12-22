import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ChevronLeft, ChevronRight, Ellipsis, ExternalLink, FileDown, FilePenLine, FileText, History, Printer, Send } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import { permitsTable, type Permission } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type DocumentAction, type TextPdfLayout } from "@/documents/api";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { InvoiceSendingStatus } from "@/documents/components/InvoiceSendingStatus";
import { InvoiceXmlDialog } from "@/documents/components/InvoiceXmlDialog";
import { TextPdfLayoutEditor } from "@/documents/components/TextPdfLayoutEditor";
import { DocumentState, documentStatus, documentTitle, readDocument, type DocumentSnapshot, type DocumentSource } from "@/documents/lib/documentSnapshot";
import { invoiceTemplatesFromResponse } from "@/documents/lib/invoiceTemplates";
import type { InvoiceSendings } from "@/documents/lib/invoiceSending";
import { invoiceRoot } from "@/documents/lib/invoiceXml";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { DocumentSources } from "@/documents/components/DocumentSources";
import { activeDraft, documentActions, documentHistory, openDocumentView, type DocumentView } from "@/documents/lib/recordDocuments";
import { useDocumentPreview } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { einvoicingApi, type Delivery } from "@/modules/einvoicing/api";
import { archivePending, transferConfirmed } from "@/modules/einvoicing/postman/model";
import { SendingState } from "@/modules/einvoicing/sending";
import { useDeliveryRefresh } from "@/modules/einvoicing/useDeliveryRefresh";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Skeleton } from "@/shared/ui/skeleton";
import { requestConfirm } from "@/shared/utils/confirmService";
import { cn } from "@/shared/utils/utils";
import { useWorkspace } from "@/workspace/store";
import { useEnabledModules } from "@/workspace/useModuleConfiguration";

function mayEditDocument(document: DocumentSnapshot, permissions: Permission[], profile: string) {
  const root = document.source_records[0];
  return !!root && permitsTable(permissions, profile, root.table_name, "update");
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

export function DocumentDetail({ profile, id, revision, sendings, name, listActions, onBack, onSelect, onOpened, onChanged, onLock }: {
  profile: string;
  id: string;
  revision?: DocumentView;
  sendings: InvoiceSendings;
  name: (document: DocumentSnapshot) => string;
  listActions: ReactNode;
  onBack: () => void;
  onSelect: (revision?: DocumentView) => void;
  onOpened: (document: DocumentSnapshot) => void;
  onChanged: (view?: DocumentView) => void;
  onLock: (locked: boolean) => void;
}) {
  const nav = useNavigate();
  const ws = useWorkspace();
  const auth = useAuth();
  const modules = useEnabledModules(profile);
  useSyncExternalStore(sendings.subscribe, sendings.version);
  const [doc, setDoc] = useState<DocumentSnapshot | null>(null);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  const [delivery, setDelivery] = useState<Delivery>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [xmlMode, setXmlMode] = useState<"review" | "send">();
  const [layout, setLayout] = useState<TextPdfLayout | null>(null);
  const pdfViewer = useRef<HTMLObjectElement>(null);
  const active = useRef(true);
  const { preview, rendering, error: previewError, template } = useDocumentPreview(profile, doc);
  const [availableTemplateId, setAvailableTemplateId] = useState<string>();
  const ready = !!preview && !previewError && !rendering;
  const source = doc?.source_records[0];
  const actions = documentActions(doc?.history ?? [], doc?.version_number ?? 0, Boolean(doc?.archive_entry_id));
  const pinned = revision !== undefined && revision !== "draft";
  const canEdit = doc && !pinned && mayEditDocument(doc, auth.permissions, profile);
  const canApplyTemplate = canEdit && actions.applyTemplate;
  const canIssueXml = canEdit && actions.issue && modules.includes("einvoicing");
  const canArchive = modules.includes("legal_archive")
    && permitsTable(auth.permissions, profile, "legal_archive", "insert");
  const sending = doc && sendings.lookup(doc);
  const decided = sending && typeof sending === "object" ? sending : null;
  const newerDraft = !!doc?.invoice_xml && (activeDraft(doc.history) ?? 0) > doc.version_number;
  const canSend = !!(doc && decided?.can_send && !newerDraft && actions.output && !actions.historical
    && mayEditDocument(doc, auth.permissions, profile));
  const needsReview = canIssueXml && doc && !!invoiceRoot(doc.data_json);
  const detail = decided && delivery && delivery.id === decided.delivery_id && delivery.channel === decided.delivery_channel ? delivery : undefined;
  const canCredit = !!decided?.can_credit;
  const createLabel = tr("documents-finalize");
  const latestTemplate = doc?.history.filter((item) => item.finalized).at(-1)?.template_version;
  const canRevertTemplate = actions.issue && !!latestTemplate && template && latestTemplate !== template.version;

  useEffect(() => {
    if (doc) void sendings.load([doc]);
  }, [doc, sendings]);

  useEffect(() => {
    if (!decided?.delivery_id || !source || !doc) return;
    let current = true;
    void einvoicingApi.einvoicingDeliveries(profile, decided.delivery_channel, source.record_id).then(async items => {
      if (!current) return;
      const item = items.find(row => row.id === decided.delivery_id);
      setDelivery(item);
      if (item?.archive_id && !doc.archive_entry_id) {
        const { document } = await documentsApi.getDocumentVersion(profile, id, doc.version_number);
        if (current && document?.archive_entry_id) {
          setDoc(readDocument(document));
          if (!pinned) onOpened(document);
        }
      }
    }).catch(() => { if (current) setDelivery(undefined); });
    return () => { current = false; };
  }, [profile, id, doc, decided, source, pinned, onOpened]);
  useDeliveryRefresh(!changing && (decided?.state === SendingState.Sending || decided?.state === SendingState.Unconfirmed
    || (decided?.state === SendingState.Sent && !!detail && (!transferConfirmed(detail) || archivePending(detail)))), sendings.refresh);

  useEffect(() => {
    onLock(changing);
    return () => onLock(false);
  }, [changing, onLock]);

  useEffect(() => {
    let cancelled = false;
    setAvailableTemplateId(undefined);
    if (!template || !doc || !canApplyTemplate) return;
    void documentsApi.listEnabledDocumentTemplates(profile).then((response) => {
      const current = invoiceTemplatesFromResponse(response).find((item) => item.templateName === template.template_name);
      if (!cancelled && current && current.templateVersionId !== doc.template_version_id) setAvailableTemplateId(current.templateVersionId);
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
      (document) => !cancelled && mayEditDocument(document, auth.permissions, profile),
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
      const description = action === "finalize" ? tr(canIssueXml ? "documents-xml-omitted" : "documents-finalize-warning")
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
          action, profile, id, doc.version_number, action === "refresh_draft" ? availableTemplateId : undefined,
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

  async function createCreditNote() {
    if (!decided || !canCredit || changing) return;
    setChanging(true);
    setError("");
    try {
      const row = await einvoicingApi.createCreditNote(decided.document_revision);
      if (!active.current) return;
      if (row.not_copied.length) {
        toast.warning(tr("documents-credit-fill", { columns: row.not_copied.join(", ") }));
      }
      openCurrentSource({ ...row, profile_name: profile });
    } catch (cause) {
      if (active.current) setError(translateError(cause));
    } finally {
      if (active.current) setChanging(false);
    }
  }

  function printDocument() {
    if (!actions.output || !ready || !preview) return;
    if (preview.kind === "pdf") {
      try {
        const viewer = pdfViewer.current?.contentWindow;
        if (!viewer) throw new Error();
        viewer.print();
      } catch {
        setError(tr("print-invoice-preview-unavailable"));
      }
      return;
    }
    if (preview.kind !== "text") return;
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

  async function download(pdfLayout?: TextPdfLayout) {
    if (!doc || !actions.output || !ready || !preview || preview.kind === "draft" || !preview.bytes) return;
    setChanging(true);
    setError("");
    try {
      const text = preview.kind === "text" && !pdfLayout;
      const extension = text ? "txt" : "pdf";
      const file = `${invoiceFileStem("invoice", id, doc.data_json)}.${extension}`;
      const path = await save({ defaultPath: file, filters: [{ name: text ? "Text" : "PDF", extensions: [extension] }] });
      if (!path) return;
      if (preview.kind === "text" && pdfLayout) {
        const { pdf, pages } = await documentsApi.renderTextPdf(preview.text, pdfLayout);
        if (pages > 1) toast.warning(tr("text-pdf-overflow", { pages: String(pages) }));
        await writeFile(path, Uint8Array.from(pdf));
        setLayout(null);
      } else await writeFile(path, preview.bytes);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setChanging(false);
    }
  }

  const draftOutput = <>
    {preview?.kind === "draft" && preview.pages.map((url) => <img key={url} src={url} className="mx-auto max-w-full border shadow-sm" alt={tr("record-documents-preview")} />)}
    {preview?.kind === "text" && <pre className="w-max min-w-full rounded-md border bg-background p-4 text-xs">{preview.text}</pre>}
  </>;

  function openCurrentSource(record: DocumentSource) {
    if (!ws.openExactRecord(record.profile_name, record.table_name, record.record_id)) {
      setError(tr("documents-source-record-invalid"));
      return;
    }
    nav("/record?view=form");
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
            </div>
            <DocumentStatus state={documentStatus(doc)} archiveEntryId={doc.archive_entry_id} expanded />
            {actions.historical && <span className="text-xs text-muted-foreground">{tr("documents-previous-version")}</span>}
          </>}
        </div>
        {sending && <InvoiceSendingStatus sending={sending} detail={detail} expanded />}
        {newerDraft && !actions.historical && decided?.can_send &&
          <FeedbackAlert tone="warning">{tr("documents-xml-newer-draft")}</FeedbackAlert>}
        <div className="flex flex-wrap items-center gap-2">
            {canSend && (
              <Button size="sm" disabled={changing} onClick={() => setXmlMode("send")}>
                <Send />{tr("documents-xml-send")}
              </Button>
            )}
            {canCredit && <Button size="sm" variant="outline" disabled={changing} onClick={() => void createCreditNote()}>
              {tr("documents-xml-credit")}
            </Button>}
            {canEdit && actions.issue && !needsReview && (
              <Button size="sm" disabled={changing || !ready} onClick={() => void changeDocument("finalize")}>{createLabel}</Button>
            )}
            {(canIssueXml || (actions.output && doc?.invoice_xml)) && (
              <Button size="sm" variant={needsReview ? "default" : "outline"} disabled={changing || (!!canIssueXml && !ready)} onClick={() => setXmlMode("review")}>
                {tr(canIssueXml ? "documents-xml-review-title" : "documents-invoice-xml")}
              </Button>
            )}
            {actions.output && <Button size="sm" disabled={changing || !ready} onClick={printDocument}><Printer />{tr("nav-print")}</Button>}
            {(actions.openDraft || (pinned && actions.issue)) && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect("draft")}>
              <FilePenLine />{tr("documents-open-draft")}
            </Button>}
            {actions.openIssued && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect()}>{tr("documents-latest")}</Button>}
            {availableTemplateId && <Button size="sm" variant="outline" disabled={changing} onClick={() => void changeDocument("refresh_draft")}>
              <FileText />{tr("documents-apply-template")}
            </Button>}
            {doc && <DocumentSources profile={profile} document={doc} template={template} templatePending={!template && rendering} disabled={changing} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={changing}><Ellipsis />{tr("gui-more")}</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {actions.output && (
                  <DropdownMenuItem disabled={!ready} onSelect={() => void download()}>
                    <FileDown />{preview?.kind === "text" ? tr("print-invoice-save-text") : tr("print-invoice-save-pdf")}
                  </DropdownMenuItem>
                )}
                {actions.output && preview?.kind === "text" && (
                  <DropdownMenuItem disabled={!ready} onSelect={() => setLayout(preview.layout ?? DEFAULT_TEXT_PDF_LAYOUT)}>
                    <FileText />{tr("documents-generate-pdf")}
                  </DropdownMenuItem>
                )}
                {doc && <DropdownMenuItem onSelect={() => setHistoryOpen(true)}><History />{tr("documents-history")}</DropdownMenuItem>}
                {source && <DropdownMenuItem onSelect={() => openCurrentSource(source)}><ExternalLink />{tr("documents-open-current-row")}</DropdownMenuItem>}
                {needsReview && ready && <DropdownMenuItem onSelect={() => void changeDocument("finalize")}>{tr("documents-issue-without-xml")}</DropdownMenuItem>}
                {canEdit && canRevertTemplate && <DropdownMenuItem onSelect={() => void changeDocument("discard_draft")}>{tr("documents-discard")}</DropdownMenuItem>}
                {actions.archive && !doc?.invoice_xml && canArchive && <DropdownMenuItem onSelect={() => void changeDocument("archive")}><Archive />{tr("legal-archive-store")}</DropdownMenuItem>}
                {doc && <DropdownMenuSeparator />}
                {listActions}
              </DropdownMenuContent>
            </DropdownMenu>
        </div>
      </div>
      {doc && historyOpen && <VersionHistory document={doc} onClose={() => setHistoryOpen(false)}
        onSelect={(version) => onSelect(version === activeDraft(doc.history) ? "draft" : version)} />}
      {doc && xmlMode && (doc.invoice_xml || (canIssueXml && ready)) && (
        <InvoiceXmlDialog key={doc.version_number} profile={profile} document={doc} busy={changing} setBusy={setChanging}
          sending={xmlMode === "send"} canSend={canSend} output={draftOutput} onOpen={openCurrentSource}
          onClose={() => setXmlMode(undefined)} onChanged={onChanged} />
      )}
      {error && !layout && <ErrorAlert>{error}</ErrorAlert>}
      {previewError && <ErrorAlert>{previewError}</ErrorAlert>}
      <div className="relative min-w-0 rounded-b-xl bg-muted" aria-busy={rendering}>
          {(!doc && !error || rendering) && <Skeleton className="h-[50dvh]" />}
          <div className={cn("max-h-[max(22rem,calc(100dvh-20rem))] space-y-3 overflow-auto p-3", !ready && "opacity-50")}>
            {draftOutput}
            {preview?.kind === "pdf" && (
              <object ref={pdfViewer} data={preview.url} type="application/pdf" aria-label={tr("record-documents-preview")} className="h-[max(21rem,calc(100dvh-22rem))] w-full">
                <p className="p-4 text-sm text-muted-foreground">{tr("print-invoice-preview-unavailable")}</p>
              </object>
            )}
          </div>
      </div>
      {layout && preview?.kind === "text" && <Dialog open onOpenChange={(open) => { if (!open && !changing) setLayout(null); }}>
        <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{tr("documents-generate-pdf")}</DialogTitle></DialogHeader>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <TextPdfLayoutEditor text={preview.text} layout={layout} onChange={(update) => setLayout(update(layout))} disabled={changing} />
          <Button disabled={changing} onClick={() => void download(layout)}><FileDown />{tr("print-invoice-save-pdf")}</Button>
        </DialogContent>
      </Dialog>}
    </section>
  );
}
