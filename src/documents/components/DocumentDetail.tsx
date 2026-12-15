import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ChevronLeft, ChevronRight, Ellipsis, ExternalLink, FileDown, FilePenLine, FileText, History, Pencil, Printer } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { toast } from "sonner";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type DocumentAction, type TextPdfLayout } from "@/documents/api";
import { DocumentStatus } from "@/documents/components/DocumentBrowser";
import { DocumentFields } from "@/documents/components/DocumentFields";
import { TextPdfLayoutEditor } from "@/documents/components/TextPdfLayoutEditor";
import { draftContent, draftTree, type DraftChanges } from "@/documents/lib/documentDraft";
import { documentTitle, readDocument, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { documentActions, documentHistory, documentRevision, type DocumentView } from "@/documents/lib/recordDocuments";
import { useDocumentPreview } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { moduleScope } from "@/modules/shared/modules";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Skeleton } from "@/shared/ui/skeleton";
import { requestConfirm } from "@/shared/utils/confirmService";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { cn } from "@/shared/utils/utils";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";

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
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{tr("documents-history")}</DialogTitle></DialogHeader>
        {documentHistory(document.history).map(({ version, revision, draft, drafts }) => (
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
                {row(revision, `v${version} · ${revisionLabel(draft)}`)}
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

export function DocumentDetail({ profile, id, revision, name, listActions, onBack, onSelect, onChanged, onLock, onEditing }: {
  profile: string;
  id: string;
  revision?: DocumentView;
  name: (document: DocumentSnapshot) => string;
  listActions: ReactNode;
  onBack: () => void;
  onSelect: (revision?: DocumentView) => void;
  onChanged: (view?: DocumentView) => void;
  onLock: (locked: boolean) => void;
  onEditing: (editing: boolean) => void;
}) {
  const nav = useNavigate();
  const ws = useWorkspace();
  const auth = useAuth();
  const modules = useModuleConfiguration(moduleScope(profile));
  const [doc, setDoc] = useState<DocumentSnapshot | null>(null);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  const [changes, setChanges] = useState<DraftChanges | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [layout, setLayout] = useState<TextPdfLayout | null>(null);
  const pdfViewer = useRef<HTMLObjectElement>(null);
  const active = useRef(true);
  const editing = changes !== null;
  const dirty = Boolean(changes?.size);
  const content = doc?.data_json ?? "";
  const root = useMemo(() => editing ? draftTree(content) : null, [editing, content]);
  const data = useMemo(() => changes ? draftContent(content, changes) : content, [changes, content]);
  const { preview, rendering, error: previewError } = useDocumentPreview(profile, doc, data);
  const ready = !!preview && !previewError && !rendering;
  const source = doc?.source_records[0];
  const actions = documentActions(doc?.history ?? [], doc?.version_number ?? 0, Boolean(doc?.archive_entry_id));
  const canEdit = source && permitsTable(auth.permissions, profile, source.table_name, "update");
  const canArchive = modules.configuration?.effective_modules.includes("legal_archive")
    && permitsTable(auth.permissions, profile, "legal_archive", "insert");
  const createLabel = doc && doc.document_version > 1 ? tr("documents-create-version") : tr("documents-finalize");

  useEffect(() => {
    onLock(dirty || changing);
    onEditing(editing);
    return () => { onLock(false); onEditing(false); };
  }, [dirty, changing, editing, onLock, onEditing]);

  useEffect(() => {
    let cancelled = false;
    active.current = true;
    const request = typeof revision === "number" ? documentsApi.getDocumentVersion(profile, id, revision) : documentsApi.getDocument(profile, id);
    void request.then(async ({ document }) => {
      if (cancelled) return;
      if (revision !== undefined && document) {
        const target = documentRevision(document.history, revision);
        if (target !== undefined && target !== document.version_number) {
          document = (await documentsApi.getDocumentVersion(profile, id, target)).document;
        }
      }
      if (!document || (revision !== undefined && documentRevision(document.history, revision) !== document.version_number)) {
        throw new Error(tr("documents-snapshot-not-found"));
      }
      if (!cancelled) setDoc(readDocument(document));
    }).catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; active.current = false; };
  }, [profile, id, revision]);

  async function changeDocument(action: DocumentAction | "save" | "archive") {
    if (!doc || changing) return;
    if (action === "finalize" || action === "discard_draft" || action === "archive") {
      const title = action === "finalize" ? createLabel : action === "archive" ? tr("legal-archive-store") : tr("documents-discard");
      const description = action === "finalize" ? tr("documents-finalize-warning")
        : action === "archive" ? tr("documents-archive-warning") : tr("documents-discard-warning");
      if (!await requestConfirm({ title: `${title} · ${documentTitle(doc)}`, description, confirmLabel: title, destructive: action === "discard_draft" })) return;
    }
    if (!active.current) return;
    setChanging(true);
    setError("");
    try {
      if (action === "archive") {
        if (!actions.correct || !canArchive || !ready || !preview || preview.kind === "draft") return;
        const pdf = preview.kind === "pdf" ? preview : undefined;
        const entry = await legalArchiveApi.archiveStoreDocument(profile, id, doc.version_number, pdf?.bytes ?? new Uint8Array(), pdf?.compiler ?? "");
        toast.success(tr("legal-archive-stored", { id: String(entry.id) }));
      } else if (action === "save") {
        if (!dirty || !canEdit || data === null) return;
        await documentsApi.updateDocument(profile, id, doc.version_number, data);
      } else {
        await documentsApi.changeState(action, profile, id, doc.version_number);
      }
      if (active.current) onChanged(action === "save" || action === "start_draft" ? "draft" : undefined);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setChanging(false);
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
    if (!doc || !actions.output || !ready || !preview || preview.kind === "draft") return;
    setChanging(true);
    setError("");
    try {
      const text = preview.kind === "text" && !pdfLayout;
      const extension = text ? "txt" : "pdf";
      const file = `${invoiceFileStem("invoice", id, content)}.${extension}`;
      const path = await save({ defaultPath: file, filters: [{ name: text ? "Text" : "PDF", extensions: [extension] }] });
      if (!path) return;
      if (preview.kind === "pdf") await writeFile(path, preview.bytes);
      else if (pdfLayout) {
        const { pdf, pages } = await documentsApi.renderTextPdf(preview.text, pdfLayout);
        if (pages > 1) toast.warning(tr("text-pdf-overflow", { pages: String(pages) }));
        await writeFile(path, Uint8Array.from(pdf));
        setLayout(null);
      } else await writeTextFile(path, preview.text);
    } catch (cause) {
      setError(translateError(cause));
    } finally {
      setChanging(false);
    }
  }

  function openSource() {
    if (!source || !ws.openExactRecord(source.profile_name, source.table_name, source.record_id)) {
      setError(tr("documents-source-record-invalid"));
      return;
    }
    nav("/record");
  }

  return (
    <section className="@container/detail min-w-0 rounded-xl border bg-card" data-dirty={dirty || undefined}>
      <div className="sticky top-0 z-10 space-y-2 rounded-t-xl border-b bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="ghost" aria-label={tr("nav-documents")} title={tr("nav-documents")} disabled={dirty || changing} onClick={onBack}><ChevronLeft /></Button>
          {doc && <>
            <div className="min-w-0 flex-1 basis-32">
              <h2 className="truncate font-semibold">{documentTitle(doc)}</h2>
              <p className="truncate text-xs text-muted-foreground" title={name(doc)}>{name(doc)}</p>
            </div>
            <DocumentStatus document={doc} />
            {actions.historical && <span className="text-xs text-muted-foreground">{tr("documents-previous-version")}</span>}
          </>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? <>
            <Button size="sm" disabled={!dirty || changing || !canEdit || data === null} onClick={() => void changeDocument("save")}>{tr("documents-save-draft")}</Button>
            <Button size="sm" variant="outline" disabled={changing} onClick={async () => {
              if (await confirmUnsavedChanges(dirty)) { setChanges(null); setError(""); }
            }}>{tr("common-cancel")}</Button>
            <Button size="sm" variant="secondary" className="@[44rem]/detail:hidden" onClick={() => setShowPreview(!showPreview)}>
              {showPreview ? tr("record-fields-heading") : tr("gui-preview")}
            </Button>
            {dirty && <span className="text-xs text-muted-foreground">{tr("gui-unsaved")}</span>}
          </> : <>
            {canEdit && actions.edit && (
              <Button size="sm" disabled={changing || !ready} onClick={() => void changeDocument("finalize")}>{createLabel}</Button>
            )}
            {actions.output && <Button size="sm" disabled={changing || !ready} onClick={printDocument}><Printer />{tr("nav-print")}</Button>}
            {actions.openDraft && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect("draft")}>
              <FilePenLine />{tr("documents-open-draft")}
            </Button>}
            {actions.openIssued && <Button size="sm" variant="outline" disabled={changing} onClick={() => onSelect()}>{tr("documents-latest")}</Button>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={changing}><Ellipsis />{tr("gui-more")}</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {canEdit && actions.edit && <DropdownMenuItem onSelect={() => { setShowPreview(false); setChanges(new Map()); }}>
                  <Pencil />{tr("gui-edit")}
                </DropdownMenuItem>}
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
                {canEdit && actions.correct && <DropdownMenuItem onSelect={() => void changeDocument("start_draft")}>
                  <FilePenLine />{tr("documents-correct")}
                </DropdownMenuItem>}
                {doc && <DropdownMenuItem onSelect={() => setHistoryOpen(true)}><History />{tr("documents-history")}</DropdownMenuItem>}
                {source && <DropdownMenuItem onSelect={openSource}><ExternalLink />{tr("documents-open-row")}</DropdownMenuItem>}
                {canEdit && actions.discard && <DropdownMenuItem variant="destructive" onSelect={() => void changeDocument("discard_draft")}>{tr("documents-discard")}</DropdownMenuItem>}
                {actions.correct && canArchive && <DropdownMenuItem disabled={!ready} onSelect={() => void changeDocument("archive")}><Archive />{tr("legal-archive-store")}</DropdownMenuItem>}
                {doc && <DropdownMenuSeparator />}
                {listActions}
              </DropdownMenuContent>
            </DropdownMenu>
          </>}
        </div>
      </div>
      {doc && historyOpen && <VersionHistory document={doc} onClose={() => setHistoryOpen(false)} onSelect={onSelect} />}
      {error && !layout && <ErrorAlert>{error}</ErrorAlert>}
      {previewError && <ErrorAlert>{previewError}</ErrorAlert>}
      <div className={cn("grid min-w-0", editing && "@[44rem]/detail:grid-cols-[minmax(0,1fr)_minmax(17rem,36%)]")}>
        <div className={cn("relative min-w-0 rounded-b-xl bg-muted", editing && !showPreview && "hidden @[44rem]/detail:block")} aria-busy={rendering}>
          {rendering && preview && <p role="status" className="absolute left-2 top-2 z-10 rounded-md border bg-card px-3 py-1 text-xs">{tr("gui-previewing")}</p>}
          {(!doc && !error || rendering && !preview) && <Skeleton className="h-[50dvh]" />}
          <div className={cn("max-h-[max(22rem,calc(100dvh-20rem))] space-y-3 overflow-auto p-3", !ready && "opacity-50")}>
            {preview?.kind === "draft" && preview.pages.map((url) => <img key={url} src={url} className="mx-auto max-w-full border shadow-sm" alt={tr("record-documents-preview")} />)}
            {preview?.kind === "text" && <pre className="w-max min-w-full rounded-md border bg-background p-4 text-xs">{preview.text}</pre>}
            {preview?.kind === "pdf" && (
              <object ref={pdfViewer} data={preview.url} type="application/pdf" aria-label={tr("record-documents-preview")} className="h-[max(21rem,calc(100dvh-22rem))] w-full">
                <p className="p-4 text-sm text-muted-foreground">{tr("print-invoice-preview-unavailable")}</p>
              </object>
            )}
          </div>
        </div>
        {doc && changes && <aside className={cn("min-w-0 @[44rem]/detail:max-h-[max(22rem,calc(100dvh-20rem))] @[44rem]/detail:overflow-auto @[44rem]/detail:border-l", showPreview && "hidden @[44rem]/detail:block")}>
          {root ? <DocumentFields profile={profile} templateVersion={doc.template_version_id} root={root} source={content} changes={changes} onChange={setChanges} disabled={changing} /> : <ErrorAlert>{tr("print-invoice-record-malformed")}</ErrorAlert>}
        </aside>}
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
