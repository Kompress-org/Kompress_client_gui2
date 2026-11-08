import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { TabsContent } from "@/components/ui/tabs";
import { DocumentTemplatesSection } from "@/components/invoices/DocumentTemplatesSection";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { canManage, STRUCT_TABLE } from "@/lib/authz";
import { PageLayout, PageHeaderRow } from "@/components/layout/PageLayout";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/components/layout/Disclosure";
import { formatLocalDateTime, formatTemporal } from "@/lib/temporal";
import { EntryKind, type Entry } from "@/features/legal_archive/api";
import { type DocumentDataChangeKind, documentDataChangeKindLabel, parseDocumentDataChangeKind } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type InvoiceTemplateFormat } from "@/api/tauri";
import { invoiceTemplatesFromResponse } from "@/lib/invoiceTemplates";
import { useAuth, useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { Files, FileText, FilePlus, FileUp, Archive, Download, Eye, SearchX, ChevronLeft, ChevronRight, FileDown, Save, ExternalLink } from "lucide-react";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { invoiceFileStem, invoiceIdentifier } from "@/lib/invoiceIdentity";
import { useNavigate, useSearchParams } from "react-router-dom";
import { InvoiceDataReview } from "@/components/invoices/InvoiceDataReview";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";
import { RefreshButton } from "@/components/layout/RefreshButton";

function prettyDocumentData(value: unknown): string {
  const raw = typeof value === "string" ? value : JSON.stringify(value ?? {});
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

type DocumentSnapshot = Record<string, any> & { change_kind: DocumentDataChangeKind };

const archiveKey = (documentId: unknown, version: unknown) => `${documentId}:${version}`;

export default function DocumentsPage() {
  const ws = useWorkspace();
  const auth = useAuth();
  const [section, setSection] = useState("documents");
  const canManageTemplates = canManage(auth.permissions, STRUCT_TABLE);
  // Only text templates can be written in the app; Typst ones are imported.
  const templateModules = useModuleConfiguration(moduleScope(ws.selectedProfile));
  const canWriteTemplates = canManageTemplates && !!templateModules.configuration?.effective_modules.includes("documents_text");
  const visibleSection = (section === "new-template" ? canWriteTemplates : section === "documents" || canManageTemplates) ? section : "documents";
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedDocumentId = searchParams.get("document") ?? "";
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const rendererVersion = useRef("");
  const table = ws.selectedTable;
  const [scope, setScope] = useState<"table" | "profile">(table ? "table" : "profile");
  const [docs, setDocs] = useState<DocumentSnapshot[]>([]);
  const [filter, setFilter] = useState("");
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [latestVersion, setLatestVersion] = useState<number | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<DocumentSnapshot | null>(null);
  const [savedContent, setSavedContent] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [previewText, setPreviewText] = useState("");
  // A profile uses one document provider, so its templates share one format.
  const [documentFormat, setDocumentFormat] = useState<InvoiceTemplateFormat>("typst");
  const [compilerVersion, setCompilerVersion] = useState("");
  const [compilerMismatch, setCompilerMismatch] = useState("");
  const loadRequest = useRef(0);
  const [archived, setArchived] = useState<Map<string, Entry> | null>(null);
  const invoiceReviewData = useMemo(() => {
    try {
      const data = JSON.parse(content);
      return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    } catch { return null; }
  }, [content]);

  // Archived document entries carry their document id and version in the metadata.
  async function loadArchive(targetProfile = profile) {
    try {
      const map = new Map<string, Entry>();
      for (let before = 0; ;) {
        const page = await api.archiveEntries(targetProfile, EntryKind.Document, before);
        for (const entry of page) {
          try {
            const meta = JSON.parse(entry.metadata_json);
            const key = archiveKey(meta.document_id, meta.version_number);
            if (!map.has(key)) map.set(key, entry);
          } catch { /* entry without document metadata */ }
        }
        if (page.length < 100) break;
        before = page[page.length - 1].id;
      }
      setArchived(map);
    } catch { setArchived(null); }
  }

  async function archiveSnapshot() {
    if ((!pdfBytes && !previewText) || !selectedId || selectedVersion == null) return;
    try {
      const entry = await api.archiveStoreDocument(profile, Number(selectedId), selectedVersion, pdfBytes ?? new Uint8Array(), rendererVersion.current);
      toast.success(tr("legal-archive-stored", { id: String(entry.id) }));
      await loadArchive();
    } catch(e:any){ setError(translateError(e)); }
  }

  useEffect(() => {
    if (!profile) return;
    api.listEnabledDocumentTemplates(profile)
      .then((response) => setDocumentFormat(invoiceTemplatesFromResponse(response)[0]?.format ?? "typst"))
      .catch(() => setDocumentFormat("typst"));
  }, [profile]);

  function clearPdfPreview() {
    setPdfBytes(null);
    setPreviewText("");
    setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return ""; });
    setCompilerVersion("");
    setCompilerMismatch("");
  }

  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  async function load(requestedScope: "table" | "profile" = scope, targetProfile = profile, targetTable = table) {
    const request = ++loadRequest.current;
    if (!targetProfile) { setError(tr("msg-choose-a-profile")); return; }
    setBusy(true); setError("");
    try {
      void loadArchive(targetProfile);
      const res = await api.listDocuments(targetProfile, requestedScope === "table" && targetTable ? targetTable : null);
      if (request === loadRequest.current) setDocs((res.documents ?? res ?? []).map((document: any) => ({
        ...document, change_kind: parseDocumentDataChangeKind(document.change_kind),
      })));
    } catch(e:any){ if (request === loadRequest.current) setError(translateError(e)); } finally { if (request === loadRequest.current) setBusy(false); }
  }

  function clearDocumentSelection() {
    setSelectedDocument(null); setSelectedId(""); setSelectedVersion(null); setLatestVersion(null); setContent(""); setSavedContent(""); setSuccess(""); clearPdfPreview();
  }

  async function backToList() {
    if (!await confirmDiscardUnsavedChanges(content !== savedContent)) return;
    clearDocumentSelection();
  }

  async function changeScope(nextScope: "table" | "profile") {
    if (nextScope === scope) return;
    if (!await confirmDiscardUnsavedChanges(content !== savedContent)) return;
    setScope(nextScope);
    clearDocumentSelection();
    void load(nextScope);
  }

  useEffect(() => {
    clearDocumentSelection();
    setDocs([]);
    setBusy(false);
    setError("");
    const nextScope = table ? "table" : "profile";
    setScope(nextScope);
    if (profile) void load(nextScope, profile, table);
    return () => { loadRequest.current += 1; };
  }, [profile, table]);

  useEffect(() => {
    if (!profile || !requestedDocumentId) return;
    void openDoc(requestedDocumentId, undefined, undefined, true).then((opened) => { if (opened) setSearchParams({}, { replace: true }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, requestedDocumentId]);

  const showDetail = Boolean(selectedId) || opening;

  const filtered = docs.filter((d: any) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    const id = d.document_id ?? d.documentId ?? d.id ?? "";
    const sources = d.source_records ?? d.sourceRecords ?? [];
    const data = d.data_json ?? d.dataJson ?? "";
    return String(d.label ?? id).toLowerCase().includes(q)
      || String(id).includes(q)
      || invoiceIdentifier(data).toLowerCase().includes(q)
      || String(data).toLowerCase().includes(q)
      || sources.some((source: any) => `${source.table_name ?? source.tableName ?? ""} ${source.record_id ?? source.recordId ?? ""}`.toLowerCase().includes(q));
  });

  async function openDoc(id: string, version?: number, knownLatestVersion?: number, skipDirtyCheck = false) {
    if (!skipDirtyCheck && content !== savedContent && (id !== selectedId || version !== selectedVersion) && !await confirmDiscardUnsavedChanges(true)) return;
    setOpening(true); setError(""); setSuccess(""); clearPdfPreview();
    try {
      const res = version != null ? await api.getDocumentVersion(profile, id, version) : await api.getDocument(profile, id);
      const document = res?.document ?? res;
      if (!document || typeof document !== "object") throw new Error(tr("documents-snapshot-not-found"));
      const changeKind = parseDocumentDataChangeKind(document.change_kind);
      const nextContent = prettyDocumentData(document.data_json ?? document.dataJson);
      setContent(nextContent);
      setSavedContent(nextContent);
      setSelectedDocument({ ...document, change_kind: changeKind });
      setSelectedId(String(document.document_id ?? document.documentId ?? id));
      const openedVersion = Number(document.version_number ?? document.versionNumber ?? version ?? 0) || null;
      setSelectedVersion(openedVersion);
      setLatestVersion(knownLatestVersion ?? latestVersion ?? openedVersion);
      return true;
    } catch(e:any){ setError(translateError(e)); return false; } finally { setOpening(false); }
  }

  async function saveSnapshot() {
    if (!selectedId) return;
    try {
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}${selectedVersion != null ? `-v${selectedVersion}` : ""}.json` });
      if (path) await writeTextFile(path, content);
    } catch(e:any){ setError(translateError(e)); }
  }

  async function openSourceRecord(source: any) {
    if (!await confirmDiscardUnsavedChanges(content !== savedContent)) return;
    const sourceProfile = String(source.profile_name ?? source.profileName ?? "");
    const sourceTable = String(source.table_name ?? source.tableName ?? "");
    const sourceId = String(source.record_id ?? source.recordId ?? "");
    if (!ws.openExactRecord(sourceProfile, sourceTable, sourceId)) {
      setError(tr("documents-source-record-invalid"));
      return;
    }
    nav("/record");
  }

  async function saveAdjustment() {
    if (!selectedId || content === savedContent) return;
    try {
      const data = JSON.parse(content);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    } catch { setError(tr("documents-json-invalid")); return; }
    setOpening(true); setError(""); setSuccess("");
    try {
      await compileArchivedPdf();
      const response: any = await api.updateDocument(profile, selectedId, selectedVersion ?? 0, content);
      const version = Number(response?.version_number ?? response?.versionNumber ?? 0);
      await load();
      await openDoc(selectedId, version || undefined, version || undefined, true);
      setSuccess(tr("documents-adjustment-saved", { version: String(version || "?") }));
    } catch(e:any){ setError(translateError(e)); } finally { setOpening(false); }
  }

  async function renderArchivedPdf() {
    if (!selectedDocument || !selectedId || !content) return;
    setRendering(true); setError("");
    try {
      await compileArchivedPdf();
    } catch(e:any){ clearPdfPreview(); setError(translateError(e)); } finally { setRendering(false); }
  }

  async function compileArchivedPdf() {
    if (!selectedDocument || !selectedId || !content) throw new Error(tr("documents-snapshot-not-found"));
    const templateVersionId = String(selectedDocument.template_version_id ?? selectedDocument.templateVersionId ?? "");
    if (!templateVersionId) throw new Error(tr("documents-template-version-missing"));
    const templateResponse: any = await api.getDocumentTemplate(profile, selectedId, templateVersionId);
    const template = templateResponse?.template_version ?? templateResponse?.templateVersion;
    const source = String(template?.source_code ?? template?.sourceCode ?? "");
    if (!source) throw new Error(tr("documents-template-version-missing"));
    if (template?.format === "text") {
      // The server renders text itself when it archives, so nothing is sent.
      rendererVersion.current = "";
      setPreviewText(await api.renderTextInvoice(source, content));
      return;
    }
    const response = await api.renderInvoicePdf(source, content);
    const bytes = Uint8Array.from(response.pdf);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
    setPdfBytes(bytes);
    setCompilerVersion(response.compiler_version);
    const expected = String(template?.renderer_version ?? template?.rendererVersion ?? "").trim();
    rendererVersion.current = expected;
    setCompilerMismatch(expected && !response.compiler_version.includes(expected)
      ? tr("print-invoice-compiler-mismatch", { expected, actual: response.compiler_version })
      : "");
  }

  async function savePdf() {
    if (previewText && selectedId) {
      try {
        const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}-v${selectedVersion ?? 1}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] });
        if (path) await writeTextFile(path, previewText);
      } catch(e:any){ setError(translateError(e)); }
      return;
    }
    if (!pdfBytes || !selectedId) return;
    try {
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}-v${selectedVersion ?? 1}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, pdfBytes);
      // Saving a copy keeps nothing; the user archives when the document is issued.
      if (path) {
        const document = { profile, id: Number(selectedId), version: selectedVersion ?? 1, pdf: pdfBytes, renderer: rendererVersion.current };
        toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint"), action: { label: tr("legal-archive-store"), onClick: () => {
          api.archiveStoreDocument(document.profile, document.id, document.version, document.pdf, document.renderer)
            .then(entry => toast.success(tr("legal-archive-stored", { id: String(entry.id) })))
            .catch(cause => toast.error(translateError(cause)));
        } } });
      }
    } catch(e:any){ setError(translateError(e)); }
  }

  return (
    <PageLayout data-dirty={content !== savedContent ? "true" : undefined}>
      <SectionSwitcher
        value={visibleSection}
        onSwitch={setSection}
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
          description={tr("documents-page-description", { scope: scope === "table" && table ? `${profile}/${table}` : profile })}
        />
        <div className="ml-auto flex gap-2">
          <Button
            variant={scope === "profile" ? "secondary" : "outline"}
            size="sm"
            disabled={busy}
            onClick={() => changeScope("profile")}
          >
            {tr("documents-whole-profile")}
          </Button>
          {table && (
            <Button
              variant={scope === "table" ? "secondary" : "outline"}
              size="sm"
              disabled={busy}
              onClick={() => changeScope("table")}
            >
              {tr("documents-current-table")}
            </Button>
          )}
          <RefreshButton label={tr("gui-refresh")} loading={busy} onRefresh={load} />
        </div>
      </PageHeaderRow>
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {success && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{success}</FeedbackAlert>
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
            <CardDescription>
              {tr("gui-snapshot-versions-are-immutable-opening-a-version-fetch")}
            </CardDescription>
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
            {busy ? (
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
                    const version = Number(d.version_number ?? d.versionNumber ?? d.version ?? d.row_version ?? 0);
                    const source = (d.source_records ?? d.sourceRecords ?? [])[0];
                    const invoiceNumber = invoiceIdentifier(d.data_json ?? d.dataJson);
                    const isSelected = id === selectedId;
                    const archiveEntry = archived?.get(archiveKey(id, version));
                    return (
                      <Button
                        type="button"
                        variant="ghost"
                        key={id || d.label}
                        onClick={()=>openDoc(id, version || undefined, version || undefined)}
                        className={`h-auto min-w-0 w-full justify-start rounded-none px-3 py-2.5 text-left ${isSelected?"bg-accent":""}`}
                      >
                        <FileText className="text-muted-foreground shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">
                            {d.label ?? (invoiceNumber ? tr("documents-invoice-label", { number: invoiceNumber }) : tr("dynamic-document-id", { id }))}
                          </div>
                          <div className="flex min-w-0 flex-wrap gap-x-2 whitespace-normal break-all [overflow-wrap:anywhere] text-xs text-muted-foreground">
                            {tr("msg-v")}
                            {version}
                            {" · "}
                            {formatTemporal(d.updated_at ?? d.updatedAt ?? d.created_at ?? d.createdAt ?? "")}
                            {" "}
                            {source?.record_id != null || source?.recordId != null
                              ? `${source.table_name ?? source.tableName} #${source.record_id ?? source.recordId}`
                              : ""}
                          </div>
                        </div>
                        {archived && (
                          <Badge variant={archiveEntry ? "secondary" : "outline"} className="shrink-0">
                            <Archive />
                            {archiveEntry ? `#${archiveEntry.id}` : tr("legal-archive-not-archived")}
                          </Badge>
                        )}
                        <Eye className="text-muted-foreground shrink-0" />
                      </Button>
                    );
                  })}
                  {filtered.length===0 && (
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
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={backToList}>
                <ChevronLeft />
                {tr("nav-documents")}
              </Button>
              <CardTitle className="text-base">
                {tr("msg-snapshot")}
                {selectedId ? tr("dynamic-selectedid-value2", { selectedId: selectedId, value2: selectedVersion != null ? ` v${selectedVersion}` : "" }) : ""}
              </CardTitle>
              {selectedId && (
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={tr("documents-previous-version")}
                    disabled={opening || !selectedVersion || selectedVersion <= 1}
                    onClick={() => openDoc(selectedId, (selectedVersion ?? 1) - 1, latestVersion ?? undefined)}
                  >
                    <ChevronLeft />
                  </Button>
                  <span className="min-w-14 text-center text-xs text-muted-foreground">
                    v
                    {selectedVersion ?? "?"}
                    {" / "}
                    {latestVersion ?? "?"}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={tr("documents-next-version")}
                    disabled={opening || !selectedVersion || !latestVersion || selectedVersion >= latestVersion}
                    onClick={() => openDoc(selectedId, (selectedVersion ?? 0) + 1, latestVersion ?? undefined)}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )}
              {selectedId && (
                <Badge variant="outline" className="font-mono text-xs">{tr("gui-json")}</Badge>
              )}
            </div>
            <CardDescription>{tr("documents-versioned-data-description")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 flex-1 flex flex-col min-h-0">
            {selectedDocument && (
              <div className="space-y-2 rounded-lg border bg-muted p-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">
                    {tr("documents-template-version", { version: String(selectedDocument.template_version_id ?? selectedDocument.templateVersionId ?? "?") })}
                  </Badge>
                  <Badge variant="outline">
                    {documentDataChangeKindLabel(selectedDocument.change_kind)}
                  </Badge>
                  {archived && (() => {
                    const entry = archived.get(archiveKey(selectedId, selectedVersion));
                    return entry ? (
                      <Badge variant="secondary" title={`SHA-256 ${entry.content_sha256}`}>
                        <Archive />
                        {tr("legal-archive-stored", { id: String(entry.id) })}
                        {" · "}
                        {formatLocalDateTime(entry.archived_at)}
                      </Badge>
                    ) : (
                      <Badge variant="outline">
                        <Archive />
                        {tr("legal-archive-not-archived")}
                      </Badge>
                    );
                  })()}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(selectedDocument.source_records ?? selectedDocument.sourceRecords ?? []).map((source: any) => {
                    const sourceTable = source.table_name ?? source.tableName ?? "?";
                    const sourceId = String(source.record_id ?? source.recordId ?? "?");
                    return (
                      <Button
                        key={`${source.profile_name ?? source.profileName}:${sourceTable}:${sourceId}`}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 font-mono text-xs"
                        onClick={() => openSourceRecord(source)}
                      >
                        {sourceTable}
                        {" #"}
                        {sourceId}
                        <ExternalLink />
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
            {invoiceReviewData && (
              <Disclosure defaultOpen className="space-y-2">
                <DisclosureTrigger className="cursor-pointer text-sm font-medium">
                  {tr("invoice-readable-review")}
                </DisclosureTrigger><DisclosureContent>
                <InvoiceDataReview data={invoiceReviewData} />
              </DisclosureContent></Disclosure>
            )}
            {opening ? <Skeleton className="h-[420px] w-full" /> : (
              <div className="space-y-1.5">
                <Label htmlFor="document-json-editor">{tr("invoice-exact-json")}</Label>
                <Textarea
                  id="document-json-editor"
                  value={content}
                  readOnly={selectedVersion !== latestVersion}
                  onChange={(e)=>{
                    setContent(e.target.value);
                    clearPdfPreview();
                  }}
                  placeholder={tr("gui-open-a-document-to-view-its-exact-snapshot-versioned-ro")}
                  className="h-[clamp(20rem,52vh,36rem)] min-h-0 max-w-full flex-none resize-y overflow-auto whitespace-pre font-mono text-xs"
                />
              </div>
            )}
            <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t bg-card py-2">
              <Button
                disabled={!selectedId || selectedVersion !== latestVersion || content === savedContent || opening}
                onClick={saveAdjustment}
              >
                <Save />
                {tr("documents-save-adjustment")}
              </Button>
              <Button variant="outline" disabled={!selectedId || opening} onClick={saveSnapshot}>
                <Download />
                {tr("gui-export")}
              </Button>
              <Button
                variant="secondary"
                disabled={!selectedId || opening || rendering}
                onClick={renderArchivedPdf}
              >
                <Eye />
                {documentFormat === "text"
                  ? (rendering ? tr("invoice-rendering-text") : tr("print-invoice-preview-text"))
                  : (rendering ? tr("print-invoice-rendering-pdf") : tr("print-invoice-preview-pdf"))}
              </Button>
              {archived && !archived.has(archiveKey(selectedId, selectedVersion)) && (
                <Button variant="outline" disabled={(!pdfBytes && !previewText) || opening} onClick={archiveSnapshot}>
                  <Archive />
                  {tr("legal-archive-store")}
                </Button>
              )}
              <Button variant="outline" disabled={!pdfBytes && !previewText} onClick={savePdf}>
                <FileDown />
                {documentFormat === "text" ? tr("print-invoice-save-text") : tr("print-invoice-save-pdf")}
              </Button>
              <span className="text-xs text-muted-foreground self-center ml-auto">
                {content ? tr("dynamic-length-chars", { length: content.length }) : ""}
              </span>
            </div>
            {selectedId && selectedVersion !== latestVersion && (
              <p className={uiText.hint}>{tr("documents-historical-read-only")}</p>
            )}
            {compilerVersion && (
              <p className="text-right text-xs text-muted-foreground">{compilerVersion}</p>
            )}
            {compilerMismatch && (
              <p className="text-xs text-warning-text">{compilerMismatch}</p>
            )}
            {previewText && (
              <pre className="max-h-[clamp(28rem,60vh,50rem)] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 font-mono text-xs">
                {previewText}
              </pre>
            )}
            {pdfUrl && (
              <div className="overflow-hidden rounded-lg border bg-muted">
                <object data={pdfUrl} type="application/pdf" className="h-[clamp(28rem,60vh,50rem)] w-full">
                  <p className="p-4 text-sm text-muted-foreground">
                    {tr("print-invoice-preview-unavailable")}
                  </p>
                </object>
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
