import { useDeferredLoading } from "@/shared/utils/useDeferredLoading";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { TabsContent } from "@/shared/ui/tabs";
import { DocumentTemplatesSection } from "@/documents/components/DocumentTemplatesSection";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { canManage, permitsTable, STRUCT_TABLE } from "@/auth/authz";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { formatTemporal } from "@/shared/temporal/temporal";
import { documentActions, documentHistory, type DocumentEdition } from "@/documents/lib/recordDocuments";
import { requestConfirm } from "@/shared/utils/confirmService";
import { Textarea } from "@/shared/ui/textarea";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { recordsApi } from "@/records/api";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type DocumentAction, type InvoiceTemplateFormat, type TextPdfLayout } from "@/documents/api";
import { TextPdfLayoutEditor } from "@/documents/components/TextPdfLayoutEditor";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Skeleton } from "@/shared/ui/skeleton";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { Files, FileText, FilePlus, FileUp, Archive, SearchX, ChevronDown, ChevronLeft, ChevronRight, Printer, FileDown, ExternalLink } from "lucide-react";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { useNavigate, useSearchParams } from "react-router-dom";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";

const DocumentState = { Draft: 1, Finalized: 2 } as const;
type DocumentState = typeof DocumentState[keyof typeof DocumentState];

type DocumentSnapshot = Record<string, any> & { state: DocumentState; history: DocumentEdition[] };

function readDocument(document: Record<string, any>): DocumentSnapshot {
  switch (document.state) {
    case DocumentState.Draft:
    case DocumentState.Finalized:
      return { ...document, state: document.state, history: document.history };
    default:
      throw new Error(`Invalid document state: ${String(document.state)}`);
  }
}

function revisionLabel(draft: number | null) {
  return draft === null ? tr("record-documents-state-finalized") : `${tr("documents-state-draft")} ${draft}`;
}

function stateLabel(document: DocumentSnapshot) {
  if (document.archive_entry_id) return tr("documents-state-archived");
  return revisionLabel(document.state === DocumentState.Finalized ? null : document.draft_version);
}

function VersionHistory({ document, disabled, onSelect }: {
  document: DocumentSnapshot;
  disabled: boolean;
  onSelect: (revision: number) => void;
}) {
  const [open, setOpen] = useState(false);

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
          setOpen(false);
          if (!selected) onSelect(revision);
        }}
      >
        {label}
      </Button>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button className="ml-auto" size="sm" variant="outline" disabled={disabled}>
          {tr("documents-history")} · v{document.document_version} <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-80 overflow-y-auto p-1" aria-label={tr("documents-history")}>
        {open && documentHistory(document.history).map(({ version, revision, draft, drafts }) => (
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
      </PopoverContent>
    </Popover>
  );
}

export default function DocumentsPage() {
  const ws = useWorkspace();
  const auth = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSection = searchParams.get("section");
  const validSection = requestedSection === "templates" || requestedSection === "new-template" || requestedSection === "import-template" || requestedSection === "documents"
    ? requestedSection
    : null;
  const [section, setSection] = useState(validSection ?? "documents");
  useEffect(() => {
    if (validSection) setSection(validSection);
  }, [validSection]);
  const switchSection = (next: string) => {
    if (dirty || changing) return;
    setSection(next);
    setSearchParams((current) => {
      const updated = new URLSearchParams(current);
      if (next === "documents") updated.delete("section");
      else updated.set("section", next);
      return updated;
    }, { replace: true });
  };
  const canManageTemplates = canManage(auth.permissions, STRUCT_TABLE);
  // Only text templates can be written in the app; Typst ones are imported.
  const templateModules = useModuleConfiguration(moduleScope(ws.selectedProfile));
  const canWriteTemplates = canManageTemplates && !!templateModules.configuration?.effective_modules.includes("documents_text");
  const visibleSection = (section === "new-template" ? canWriteTemplates : section === "documents" || canManageTemplates) ? section : "documents";
  const nav = useNavigate();
  const requestedDocumentId = searchParams.get("document") ?? "";
  const profile = searchParams.get("profile") || ws.selectedProfileForTable || ws.selectedProfile;
  const requestedRevision = Number(searchParams.get("revision")) || undefined;
  const documentModules = useModuleConfiguration(moduleScope(profile));
  const rendererVersion = useRef("");
  const table = profile === (ws.selectedProfileForTable || ws.selectedProfile) ? ws.selectedTable : "";
  const [scope, setScope] = useState<"table" | "profile">(table ? "table" : "profile");
  const documentScope = scope === "table" && table ? `${profile}/${table}` : profile;
  const [documentList, setDocumentList] = useState<{ scope: string; docs: DocumentSnapshot[] }>();
  const docs = documentList?.docs ?? [];
  const [filter, setFilter] = useState("");
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const dirty = editing !== null && editing !== content;
  const [draftPages, setDraftPages] = useState<string[]>([]);
  useEffect(() => () => draftPages.forEach((url) => URL.revokeObjectURL(url)), [draftPages]);
  const [selectedDocument, setSelectedDocument] = useState<DocumentSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const showDocumentsSkeleton = useDeferredLoading(busy);
  const [opening, setOpening] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [textPdfLayout, setTextPdfLayout] = useState<TextPdfLayout | null>(null);
  const [savingTextPdf, setSavingTextPdf] = useState(false);
  // Page settings of the text PDF being generated; shown while set.
  const [pdfDraftLayout, setPdfDraftLayout] = useState<TextPdfLayout | null>(null);
  const [rendered, setRendered] = useState(false);
  // A profile uses one document provider, so its templates share one format.
  const [documentFormat, setDocumentFormat] = useState<InvoiceTemplateFormat>("typst");
  const loadRequest = useRef(0);
  const rowNames = useRef(new Map<string, Promise<string>>());
  const [names, setNames] = useState<Record<string, string>>({});
  const renderRequest = useRef(0);

  function firstSource(document: DocumentSnapshot) {
    return (document.source_records ?? document.sourceRecords ?? [])[0];
  }

  function sourceKey(source: any) {
    return JSON.stringify([source?.profile_name ?? source?.profileName ?? profile, source?.table_name ?? source?.tableName, source?.record_id ?? source?.recordId]);
  }

  async function loadName(document: DocumentSnapshot) {
    const source = firstSource(document);
    if (!source) return;
    const key = sourceKey(source);
    let name = rowNames.current.get(key);
    if (!name) {
      name = recordsApi.getRecord(source.profile_name ?? source.profileName ?? profile, source.table_name ?? source.tableName, String(source.record_id ?? source.recordId))
        .then((row: any) => (row.row_display_values ?? row.rowDisplayValues ?? []).map(String).filter((value: string) => value.trim()).join(" · "))
        .catch(() => "");
      rowNames.current.set(key, name);
    }
    const value = await name;
    setNames((current) => ({ ...current, [key]: value }));
  }

  function documentName(document: DocumentSnapshot) {
    const source = firstSource(document);
    const tableName = source?.table_name ?? source?.tableName ?? "";
    const name = names[sourceKey(source)];
    return name ? (scope === "profile" ? `${tableName} · ${name}` : name) : `${tableName} · #${source?.record_id ?? source?.recordId ?? document.document_id}`;
  }

  const history = selectedDocument?.history ?? [];
  const actions = documentActions(history, selectedVersion ?? 0, Boolean(selectedDocument?.archive_entry_id));
  const canEdit = selectedDocument && permitsTable(auth.permissions, profile, firstSource(selectedDocument)?.table_name, "update");
  const canArchive = documentModules.configuration?.effective_modules.includes("legal_archive")
    && permitsTable(auth.permissions, profile, "legal_archive", "insert");
  const pending = opening || rendering || changing;
  const targetVersion = selectedDocument?.document_version;

  async function changeDocument(action: DocumentAction | "save" | "archive") {
    if (pending || !selectedId || !selectedVersion) return;
    if (action === "finalize" || action === "discard_draft" || action === "archive") {
      const title = action === "finalize" ? tr("documents-finalize") : action === "archive" ? tr("legal-archive-store") : tr("documents-discard");
      const description = action === "finalize" ? tr("documents-finalize-warning")
        : action === "archive" ? tr("documents-archive-warning") : tr("documents-discard-warning");
      if (!await requestConfirm({ title: `${title} · #${selectedId} v${targetVersion}`, description, confirmLabel: title, destructive: action === "discard_draft" })) return;
    }
    const request = renderRequest.current;
    setChanging(true);
    setError("");
    try {
      if (action === "archive") {
        const entry = await legalArchiveApi.archiveStoreDocument(profile, selectedId, selectedVersion, pdfBytes ?? new Uint8Array(), rendererVersion.current);
        toast.success(tr("legal-archive-stored", { id: String(entry.id) }));
      } else if (action === "save") {
        if (editing === null) return;
        await documentsApi.updateDocument(profile, selectedId, selectedVersion, editing);
      } else {
        await documentsApi.changeState(action, profile, selectedId, selectedVersion);
      }
      if (request !== renderRequest.current) return;
      clearDocumentSelection();
      void load();
      await openDoc(selectedId);
    } catch (cause) {
      if (request === renderRequest.current) setError(translateError(cause));
    } finally {
      setChanging(false);
    }
  }

  function printText() {
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.width = frame.style.height = "0";
    document.body.appendChild(frame);
    const page = frame.contentDocument;
    if (!page || !frame.contentWindow) { frame.remove(); return; }
    const text = page.createElement("pre");
    text.textContent = previewText;
    page.body.appendChild(text);
    frame.contentWindow.onafterprint = () => frame.remove();
    frame.contentWindow.print();
  }

  function clearPdfPreview() {
    setDraftPages([]);
    setPdfBytes(null);
    setPreviewText("");
    setTextPdfLayout(null);
    setPdfDraftLayout(null);
    setRendered(false);
    setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return ""; });
  }

  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  async function load(requestedScope: "table" | "profile" = scope, targetProfile = profile, targetTable = table) {
    const request = ++loadRequest.current;
    if (!targetProfile) { setError(tr("msg-choose-a-profile")); return; }
    const scopedTable = requestedScope === "table" && targetTable ? targetTable : null;
    const targetScope = scopedTable ? `${targetProfile}/${scopedTable}` : targetProfile;
    setBusy(true); setError("");
    try {
      const res = await documentsApi.listDocuments(targetProfile, scopedTable);
      if (request === loadRequest.current) {
        const documents = (res.documents ?? res ?? []).map(readDocument);
        setDocumentList({ scope: targetScope, docs: documents });
        documents.forEach((document: DocumentSnapshot) => { void loadName(document); });
      }
    } catch (e: any) {
      if (request !== loadRequest.current) return;
      setDocumentList((current) => current?.scope === targetScope ? current : undefined);
      setError(translateError(e));
    } finally {
      if (request === loadRequest.current) setBusy(false);
    }
  }

  function clearDocumentSelection() {
    setSelectedDocument(null); setSelectedId(""); setSelectedVersion(null); setEditing(null); setContent(""); renderRequest.current += 1; setOpening(false); setRendering(false); clearPdfPreview();
  }

  function backToList() {
    clearDocumentSelection();
  }

  function changeScope(nextScope: "table" | "profile") {
    if (nextScope === scope) return;
    setScope(nextScope);
    clearDocumentSelection();
    void load(nextScope);
  }

  useEffect(() => {
    clearDocumentSelection();
    setBusy(false);
    setError("");
    const nextScope = table ? "table" : "profile";
    setScope(nextScope);
    if (profile) void load(nextScope, profile, table);
    else setDocumentList(undefined);
    return () => { loadRequest.current += 1; renderRequest.current += 1; };
  }, [profile, table]);

  useEffect(() => {
    if (!profile || !requestedDocumentId) return;
    void openDoc(requestedDocumentId, requestedRevision).then((opened) => {
      if (opened) setSearchParams((current) => {
        current.delete("document");
        current.delete("revision");
        return current;
      }, { replace: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, requestedDocumentId, requestedRevision]);

  const showDetail = Boolean(selectedId) || opening;

  const filtered = docs.filter((d: any) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    const id = d.document_id ?? d.documentId ?? d.id ?? "";
    const sources = d.source_records ?? d.sourceRecords ?? [];
    const data = d.data_json ?? d.dataJson ?? "";
    return documentName(d).toLowerCase().includes(q)
      || String(id).includes(q)
      || String(data).toLowerCase().includes(q)
      || sources.some((source: any) => `${source.table_name ?? source.tableName ?? ""} ${source.record_id ?? source.recordId ?? ""}`.toLowerCase().includes(q));
  });

  async function openDoc(id: string, version?: number) {
    const request = ++renderRequest.current;
    setOpening(true); setRendering(false); setError(""); clearPdfPreview();
    try {
      const res = version != null ? await documentsApi.getDocumentVersion(profile, id, version) : await documentsApi.getDocument(profile, id);
      const rawDocument = res?.document;
      if (!rawDocument || typeof rawDocument !== "object") throw new Error(tr("documents-snapshot-not-found"));
      const document = readDocument(rawDocument);
      if (request !== renderRequest.current) return false;
      const data = document.data_json ?? document.dataJson ?? {};
      const nextContent = typeof data === "string" ? data : JSON.stringify(data);
      setContent(nextContent);
      setSelectedDocument(document);
      void loadName(document);
      setSelectedId(String(document.document_id ?? document.documentId ?? id));
      const openedVersion = Number(document.version_number ?? document.versionNumber ?? version ?? 0) || null;
      setSelectedVersion(openedVersion);
      setEditing(null);
      setOpening(false);
      setRendering(true);
      await renderPreview(document, String(document.document_id ?? document.documentId ?? id), nextContent, request);
      return true;
    } catch(e:any){ if (request === renderRequest.current) setError(translateError(e)); return false; } finally { if (request === renderRequest.current) { setOpening(false); setRendering(false); } }
  }

  function openSourceRecord(source: any) {
    const sourceProfile = String(source.profile_name ?? source.profileName ?? "");
    const sourceTable = String(source.table_name ?? source.tableName ?? "");
    const sourceId = String(source.record_id ?? source.recordId ?? "");
    if (!ws.openExactRecord(sourceProfile, sourceTable, sourceId)) {
      setError(tr("documents-source-record-invalid"));
      return;
    }
    nav("/record");
  }

  async function renderPreview(document: DocumentSnapshot, id: string, data: string, request: number) {
    const templateVersionId = String(document.template_version_id ?? document.templateVersionId ?? "");
    if (!templateVersionId) throw new Error(tr("documents-template-version-missing"));
    const templateResponse: any = await documentsApi.getDocumentTemplate(profile, id, templateVersionId, document.version_number);
    const template = templateResponse?.template_version ?? templateResponse?.templateVersion;
    const source = String(template?.source_code ?? template?.sourceCode ?? "");
    if (!source) throw new Error(tr("documents-template-version-missing"));
    if (template?.format === "text") {
      // The server renders text itself when it archives, so nothing is sent.
      const text = await documentsApi.renderTextInvoice(source, data);
      if (request !== renderRequest.current) return;
      setDocumentFormat("text");
      setTextPdfLayout(template.pdf_layout ?? template.pdfLayout ?? null);
      rendererVersion.current = "";
      setPreviewText(text);
      setRendered(true);
      return;
    }
    if (document.state === DocumentState.Draft) {
      const pages = await documentsApi.previewInvoiceDraft(source, data);
      if (request !== renderRequest.current) return;
      setDocumentFormat("typst");
      setDraftPages(pages.map((page) => URL.createObjectURL(new Blob([Uint8Array.from(page)], { type: "image/png" }))));
      setRendered(true);
      return;
    }
    const response = await documentsApi.renderInvoicePdf(source, data);
    if (request !== renderRequest.current) return;
    setDocumentFormat("typst");
    setRendered(true);
    const bytes = Uint8Array.from(response.pdf);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
    setPdfBytes(bytes);
    rendererVersion.current = response.compiler_version;
  }

  async function saveTextPdf(layout: TextPdfLayout) {
    if (!actions.output || !rendered || !selectedId) return;
    setSavingTextPdf(true);
    try {
      const { pdf, pages } = await documentsApi.renderTextPdf(previewText, layout);
      if (pages > 1) toast.warning(tr("text-pdf-overflow", { pages: String(pages) }));
      const bytes = Uint8Array.from(pdf);
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}-v${targetVersion}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, bytes);
    } catch(e:any){ setError(translateError(e)); } finally { setSavingTextPdf(false); }
  }

  async function savePdf() {
    if (!actions.output) return;
    if (documentFormat === "text" && rendered && selectedId) {
      try {
        const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}-v${targetVersion}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] });
        if (path) await writeTextFile(path, previewText);
      } catch(e:any){ setError(translateError(e)); }
      return;
    }
    if (!pdfBytes || !selectedId) return;
    try {
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}-v${targetVersion}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, pdfBytes);
    } catch(e:any){ setError(translateError(e)); }
  }

  return (
    <PageLayout data-dirty={dirty ? "true" : undefined}>
      <SectionSwitcher
        value={visibleSection}
        onSwitch={switchSection}
        label={tr("nav-documents")}
        sections={[
          { value: "documents", label: tr("nav-documents"), icon: <Files /> },
          { value: "templates", label: tr("nav-document-templates"), icon: <FileText />, hidden: !canManageTemplates },
          { value: "new-template", label: tr("nav-new-document-template"), icon: <FilePlus />, hidden: !canWriteTemplates },
          { value: "import-template", label: tr("nav-import-document-template"), icon: <FileUp />, hidden: !canManageTemplates },
        ]}
      >
      <TabsContent value="documents" className="space-y-4">
      <PageHeaderRow>
        <PageHeader
          icon={<Files className="h-6 w-6 text-primary-text" />}
          title={tr("nav-documents")}
          hint="documents-page-description"
          hintArgs={{ scope: documentScope }}
          description={documentScope}
        />
        <div className="ml-auto flex gap-2 max-sm:ml-0 max-sm:flex-wrap">
          <Button
            variant={scope === "profile" ? "secondary" : "outline"}
            size="sm"
            disabled={busy || dirty || changing}
            onClick={() => changeScope("profile")}
          >
            {tr("documents-whole-profile")}
          </Button>
          {table && (
            <Button
              variant={scope === "table" ? "secondary" : "outline"}
              size="sm"
              disabled={busy || dirty || changing}
              onClick={() => changeScope("table")}
            >
              {tr("documents-current-table")}
            </Button>
          )}
          <RefreshButton label={tr("gui-refresh")} loading={busy} disabled={dirty || pending} onRefresh={() => selectedId ? void openDoc(selectedId) : void load()} />
        </div>
      </PageHeaderRow>
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {!showDetail ? (
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">{tr("nav-documents")}</CardTitle>
              <Badge variant="secondary" className="ml-auto">
                {filtered.length}
                {" / "}
                {docs.length}
                {" "}
                {tr("msg-item-s")}
              </Badge>
            </div>
            <div className="pt-2">
              <Label className="sr-only">{tr("gui-filter")}</Label>
              <Input
                placeholder={tr("documents-filter-placeholder")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="h-8"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3 flex-1 flex flex-col min-h-0">
            {docs.length === 0 && busy ? showDocumentsSkeleton && (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (
              <ScrollArea className="min-h-0 flex-1">
                <div className="min-w-0 divide-y rounded-lg border">
                  {filtered.map((d:any)=>{
                    const rawId = d.document_id ?? d.documentId ?? d.id;
                    const id = String(rawId ?? "");
                    const isSelected = id === selectedId;
                    const stored = Boolean(d.archive_entry_id);
                    return (
                      <Button
                        type="button"
                        variant="ghost"
                        key={id || d.label}
                        disabled={documentList?.scope !== documentScope}
                        onClick={()=>openDoc(id)}
                        className={`h-auto min-w-0 w-full justify-start rounded-none px-3 py-2.5 text-left max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-1 ${isSelected?"bg-accent":""}`}
                      >
                        <span className="flex-1 min-w-0 truncate text-sm font-medium max-sm:basis-full">#{id} · {documentName(d)}</span>
                        <span className="text-xs text-muted-foreground">v{d.document_version}</span>
                        <Badge variant={stored ? "secondary" : "outline"} className="shrink-0">
                          {stateLabel(d)}
                        </Badge>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatTemporal(d.updated_at ?? d.updatedAt ?? d.created_at ?? d.createdAt ?? "")}
                        </span>
                      </Button>
                    );
                  })}
                  {filtered.length===0 && !busy && (
                    <div className="p-8 text-center space-y-2">
                      <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
                      <p className={uiText.help}>
                        {docs.length===0 ? tr("msg-no-documents-load-to-fetch") : tr("msg-no-documents-match-the-filter")}
                      </p>
                      {filter && (
                        <Button variant="ghost" size="sm" onClick={() => setFilter("")}>
                          {tr("gui-clear-filter")}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="sticky top-0 z-10 rounded-t-xl bg-card pb-3">
            <div className="flex items-center gap-2 max-sm:flex-wrap">
              <Button size="sm" variant="ghost" disabled={dirty || changing} onClick={backToList}>
                <ChevronLeft />
                {tr("nav-documents")}
              </Button>
              <CardTitle className="text-base max-sm:min-w-0 max-sm:flex-1 max-sm:break-words">
                {selectedDocument ? `#${selectedId} · ${documentName(selectedDocument)}` : ""}
              </CardTitle>
              {selectedDocument && (
                <>
                  <VersionHistory
                    document={selectedDocument}
                    disabled={pending || editing !== null}
                    onSelect={(revision) => void openDoc(selectedId, revision)}
                  />
                  <Badge variant="outline">{stateLabel(selectedDocument)}</Badge>
                  {firstSource(selectedDocument) && (
                    <Button size="sm" variant="link" disabled={dirty || changing} onClick={() => openSourceRecord(firstSource(selectedDocument))}>
                      <ExternalLink />
                      {tr("documents-open-row")}
                    </Button>
                  )}
                </>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3 flex-1 flex flex-col min-h-0">
            {(opening || rendering) && <Skeleton className="h-[420px] w-full" />}
            {editing !== null && (
              <div className="space-y-2">
                <Label htmlFor="draft-data">{tr("documents-copy-hint")}</Label>
                <Textarea id="draft-data" className="min-h-64 font-mono" value={editing} disabled={changing} onChange={(event) => setEditing(event.target.value)} />
                <div className="flex gap-2">
                  <Button disabled={!dirty || changing} onClick={() => void changeDocument("save")}>{tr("documents-save-draft")}</Button>
                  <Button variant="outline" disabled={changing} onClick={() => setEditing(null)}>{tr("common-cancel")}</Button>
                </div>
              </div>
            )}
            {editing === null && draftPages.map((url) => (
              <img key={url} src={url} className="mx-auto max-w-full rounded-lg border" alt={tr("record-documents-preview")} />
            ))}
            {editing === null && rendered && documentFormat === "text" && (
              <pre className="max-h-[clamp(28rem,60vh,50rem)] overflow-auto whitespace-pre rounded-lg border bg-muted p-3 font-mono text-xs">
                {previewText}
              </pre>
            )}
            {pdfUrl && (
              <div className="overflow-hidden rounded-lg border bg-muted">
                <object data={pdfUrl} type="application/pdf" className="h-[clamp(28rem,60vh,50rem)] w-full max-sm:h-[70dvh]">
                  <p className="p-4 text-sm text-muted-foreground">
                    {tr("print-invoice-preview-unavailable")}
                  </p>
                </object>
              </div>
            )}
            {editing === null && <div className="flex flex-wrap gap-2 border-t bg-card py-2 max-sm:[&>button]:flex-1">
              {canEdit && actions.edit && <>
                <Button variant="outline" disabled={pending} onClick={() => setEditing(content)}>{tr("gui-edit")}</Button>
                <Button disabled={pending || !rendered} onClick={() => void changeDocument("finalize")}>
                  {tr("documents-finalize")} v{targetVersion}
                </Button>
                {actions.discard && <Button variant="outline" disabled={pending} onClick={() => void changeDocument("discard_draft")}>{tr("documents-discard")}</Button>}
              </>}
              {canEdit && actions.correct && (
                <Button disabled={pending} onClick={() => void changeDocument("start_draft")}>{tr("documents-correct")}</Button>
              )}
              {actions.output && documentFormat === "text" && (
                <Button variant="outline" disabled={!rendered || pending} onClick={printText}><Printer />{tr("nav-print")}</Button>
              )}
              {actions.output && documentFormat === "text" && (
                <Button variant="outline" disabled={!rendered || pending} onClick={() => setPdfDraftLayout((current) => current ? null : { ...(textPdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT) })}>
                  <FileText />
                  {tr("documents-generate-pdf")}
                </Button>
              )}
              {actions.output && (
                <Button variant="outline" disabled={!rendered || pending} onClick={savePdf}>
                  <FileDown />
                  {documentFormat === "text" ? tr("print-invoice-save-text") : tr("print-invoice-save-pdf")}
                </Button>
              )}
              {actions.correct && canArchive && (
                <Button variant="outline" disabled={!rendered || pending} onClick={() => void changeDocument("archive")}>
                  <Archive />
                  {tr("legal-archive-store")}
                </Button>
              )}
            </div>}
            {actions.output && pdfDraftLayout && (
              <div className="space-y-3 border-t pt-3">
                <TextPdfLayoutEditor text={previewText} layout={pdfDraftLayout} onChange={(update) => setPdfDraftLayout((current) => current && update(current))} disabled={savingTextPdf} />
                <Button disabled={savingTextPdf} onClick={() => void saveTextPdf(pdfDraftLayout)}>
                  <FileDown />
                  {tr("print-invoice-save-pdf")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      </TabsContent>
      {canManageTemplates && <TabsContent value="templates" className="space-y-4">
        <DocumentTemplatesSection mode="published" />
      </TabsContent>}
      {canWriteTemplates && <TabsContent value="new-template" className="space-y-4">
        <DocumentTemplatesSection mode="new" />
      </TabsContent>}
      {canManageTemplates && <TabsContent value="import-template" className="space-y-4">
        <DocumentTemplatesSection mode="import" />
      </TabsContent>}
      </SectionSwitcher>
    </PageLayout>
  );
}
