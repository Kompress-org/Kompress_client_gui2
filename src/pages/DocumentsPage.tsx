import { formatTemporal } from "@/lib/temporal";
import { type DocumentDataChangeKind, documentDataChangeKindLabel, parseDocumentDataChangeKind } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { Files, FileText, Download, Eye, RefreshCw, SearchX, ChevronLeft, ChevronRight, FileDown, Save, ExternalLink } from "lucide-react";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import { invoiceFileStem, invoiceIdentifier } from "@/lib/invoiceIdentity";
import { useNavigate, useSearchParams } from "react-router-dom";
import { InvoiceDataReview } from "@/components/invoices/InvoiceDataReview";

function prettyDocumentData(value: unknown): string {
  const raw = typeof value === "string" ? value : JSON.stringify(value ?? {});
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

type DocumentSnapshot = Record<string, any> & { change_kind: DocumentDataChangeKind };

export default function DocumentsPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedDocumentId = searchParams.get("document") ?? "";
  const workspaceProfile = ws.selectedProfileForTable || ws.selectedProfile;
  const workspaceTable = ws.selectedTable;
  const [profile, setProfile] = useState(workspaceProfile);
  const [table, setTable] = useState(workspaceTable);
  const [availableTables, setAvailableTables] = useState<string[]>([]);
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
  const [compilerVersion, setCompilerVersion] = useState("");
  const [compilerMismatch, setCompilerMismatch] = useState("");
  const loadRequest = useRef(0);
  const catalogRequest = useRef(0);
  const availableProfiles = useMemo(
    () => Array.from(new Set([profile, workspaceProfile, ...ws.profiles].filter(Boolean))).sort(),
    [profile, workspaceProfile, ws.profiles],
  );
  const invoiceReviewData = useMemo(() => {
    try {
      const data = JSON.parse(content);
      return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    } catch { return null; }
  }, [content]);

  function clearPdfPreview() {
    setPdfBytes(null);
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
      const res = await api.listDocuments(targetProfile, requestedScope === "table" && targetTable ? targetTable : null);
      if (request === loadRequest.current) setDocs((res.documents ?? res ?? []).map((document: any) => ({
        ...document, change_kind: parseDocumentDataChangeKind(document.change_kind),
      })));
    } catch(e:any){ if (request === loadRequest.current) setError(translateError(e)); } finally { if (request === loadRequest.current) setBusy(false); }
  }

  function clearDocumentSelection() {
    setSelectedDocument(null); setSelectedId(""); setSelectedVersion(null); setLatestVersion(null); setContent(""); setSavedContent(""); setSuccess(""); clearPdfPreview();
  }

  function changeScope(nextScope: "table" | "profile") {
    if (nextScope === scope) return;
    if (!confirmDiscardUnsavedChanges(content !== savedContent)) return;
    setScope(nextScope);
    clearDocumentSelection();
    void load(nextScope);
  }

  useEffect(() => {
    if (ws.profiles.length === 0) {
      void api.listProfiles().then((profiles) => ws.setProfiles(profiles)).catch(() => undefined);
    }
    // The workspace selection supplies defaults; Documents owns its explicit filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!profile && availableProfiles[0]) setProfile(availableProfiles[0]);
  }, [availableProfiles, profile]);

  useEffect(() => {
    const request = ++catalogRequest.current;
    clearDocumentSelection();
    if (!profile) { setAvailableTables([]); setTable(""); setDocs([]); return; }
    void api.getTableCatalog(profile).then((catalog: any) => {
      if (request !== catalogRequest.current) return;
      const tableNames = Array.from(new Set<string>((catalog?.tables ?? []).map((candidate: any) => String(candidate.name ?? "")).filter(Boolean))).sort();
      const nextTable = tableNames.includes(table)
        ? table
        : profile === workspaceProfile && tableNames.includes(workspaceTable) ? workspaceTable : tableNames[0] ?? "";
      const nextScope = nextTable ? "table" : "profile";
      setAvailableTables(tableNames);
      setTable(nextTable);
      setScope(nextScope);
      void load(nextScope, profile, nextTable);
    }).catch((cause: any) => {
      if (request !== catalogRequest.current) return;
      setAvailableTables([]);
      setTable("");
      setScope("profile");
      setBusy(false);
      setError(translateError(cause));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  function selectProfile(value: string) {
    if (value === profile || !confirmDiscardUnsavedChanges(content !== savedContent)) return;
    loadRequest.current += 1;
    setProfile(value);
    setTable("");
    setAvailableTables([]);
    setScope("profile");
    setDocs([]);
    setBusy(false);
    clearDocumentSelection();
  }

  function selectTable(value: string) {
    if (value === table || !confirmDiscardUnsavedChanges(content !== savedContent)) return;
    setTable(value);
    setScope("table");
    clearDocumentSelection();
    void load("table", profile, value);
  }

  useEffect(() => {
    if (!profile || !requestedDocumentId) return;
    void openDoc(requestedDocumentId, undefined, undefined, true).then((opened) => { if (opened) setSearchParams({}, { replace: true }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, requestedDocumentId]);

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
    if (!skipDirtyCheck && content !== savedContent && (id !== selectedId || version !== selectedVersion) && !confirmDiscardUnsavedChanges(true)) return;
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

  function openSourceRecord(source: any) {
    if (!confirmDiscardUnsavedChanges(content !== savedContent)) return;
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
    const response = await api.renderInvoicePdf(source, content);
    const bytes = Uint8Array.from(response.pdf);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
    setPdfBytes(bytes);
    setCompilerVersion(response.compiler_version);
    const expected = String(template?.renderer_version ?? template?.rendererVersion ?? "").trim();
    setCompilerMismatch(expected && !response.compiler_version.includes(expected)
      ? tr("print-invoice-compiler-mismatch", { expected, actual: response.compiler_version })
      : "");
  }

  async function savePdf() {
    if (!pdfBytes || !selectedId) return;
    try {
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", selectedId, content)}-v${selectedVersion ?? 1}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, pdfBytes);
    } catch(e:any){ setError(translateError(e)); }
  }

  return (
    <div
      data-dirty={content !== savedContent ? "true" : undefined}
      className="min-w-0 max-w-full space-y-4 overflow-x-hidden"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Files className="h-6 w-6 text-primary" />
            {tr("nav-documents")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {tr("documents-page-description", { scope: scope === "table" && table ? `${profile}/${table}` : profile })}
          </p>
        </div>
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
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={busy}>
            <RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} />
            {tr("gui-refresh")}
          </Button>
        </div>
      </div>
      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="documents-profile">{tr("documents-profile")}</Label>
            <Select value={profile} onValueChange={selectProfile} disabled={availableProfiles.length === 0}>
              <SelectTrigger id="documents-profile">
                <SelectValue placeholder={tr("documents-profile-placeholder")} />
              </SelectTrigger>
              <SelectContent>
                {availableProfiles.map((candidate) => (
                  <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="documents-table">{tr("documents-table")}</Label>
            <Select
              value={table}
              onValueChange={selectTable}
              disabled={!profile || availableTables.length === 0}
            >
              <SelectTrigger id="documents-table">
                <SelectValue placeholder={tr("documents-table-placeholder")} />
              </SelectTrigger>
              <SelectContent>
                {availableTables.map((candidate) => (
                  <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
      {error && (
        <Alert variant="destructive">
          <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}
      {success && (
        <Alert>
          <AlertDescription className="whitespace-pre-wrap">{success}</AlertDescription>
        </Alert>
      )}
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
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
            <div className="flex gap-2">
              <Button onClick={() => void load()} disabled={busy} size="sm" className="w-full">
                <RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} />
                {" "}
                {busy ? tr("msg-loading") : tr("msg-load-documents")}
              </Button>
            </div>
            <Separator />
            {busy ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (
              <ScrollArea className="max-h-[min(32rem,55vh)] min-h-0 flex-1">
                <div className="min-w-0 divide-y rounded-lg border">
                  {filtered.map((d:any)=>{
                    const rawId = d.document_id ?? d.documentId ?? d.id;
                    const id = String(rawId ?? "");
                    const version = Number(d.version_number ?? d.versionNumber ?? d.version ?? d.row_version ?? 0);
                    const source = (d.source_records ?? d.sourceRecords ?? [])[0];
                    const invoiceNumber = invoiceIdentifier(d.data_json ?? d.dataJson);
                    const isSelected = id === selectedId;
                    return (
                      <Button
                        type="button"
                        variant="ghost"
                        key={id || d.label}
                        onClick={()=>openDoc(id, version || undefined, version || undefined)}
                        className={`h-auto min-w-0 w-full justify-start rounded-none px-3 py-2.5 text-left ${isSelected?"bg-accent":""}`}
                      >
                        <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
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
                        <Eye className="h-3 w-3 text-muted-foreground shrink-0" />
                      </Button>
                    );
                  })}
                  {filtered.length===0 && (
                    <div className="p-8 text-center space-y-2">
                      <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">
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
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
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
                    <ChevronLeft className="h-4 w-4" />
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
                    <ChevronRight className="h-4 w-4" />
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
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">
                    {tr("documents-template-version", { version: String(selectedDocument.template_version_id ?? selectedDocument.templateVersionId ?? "?") })}
                  </Badge>
                  <Badge variant="outline">
                    {documentDataChangeKindLabel(selectedDocument.change_kind)}
                  </Badge>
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
                        <ExternalLink className="ml-1 h-3 w-3" />
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
            {invoiceReviewData && (
              <details open className="space-y-2">
                <summary className="cursor-pointer text-sm font-medium">
                  {tr("invoice-readable-review")}
                </summary>
                <InvoiceDataReview data={invoiceReviewData} />
              </details>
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
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!selectedId || selectedVersion !== latestVersion || content === savedContent || opening}
                onClick={saveAdjustment}
              >
                <Save className="mr-2 h-4 w-4" />
                {tr("documents-save-adjustment")}
              </Button>
              <Button variant="outline" disabled={!selectedId || opening} onClick={saveSnapshot}>
                <Download className="mr-2 h-4 w-4" />
                {tr("gui-export")}
              </Button>
              <Button
                variant="secondary"
                disabled={!selectedId || opening || rendering}
                onClick={renderArchivedPdf}
              >
                <Eye className="mr-2 h-4 w-4" />
                {rendering ? tr("print-invoice-rendering-pdf") : tr("print-invoice-preview-pdf")}
              </Button>
              <Button variant="outline" disabled={!pdfBytes} onClick={savePdf}>
                <FileDown className="mr-2 h-4 w-4" />
                {tr("print-invoice-save-pdf")}
              </Button>
              <span className="text-xs text-muted-foreground self-center ml-auto">
                {content ? tr("dynamic-length-chars", { length: content.length }) : ""}
              </span>
            </div>
            {selectedId && selectedVersion !== latestVersion && (
              <p className="text-xs text-muted-foreground">{tr("documents-historical-read-only")}</p>
            )}
            {compilerVersion && (
              <p className="text-right text-xs text-muted-foreground">{compilerVersion}</p>
            )}
            {compilerMismatch && (
              <p className="text-xs text-warning-text">{compilerMismatch}</p>
            )}
            {pdfUrl && (
              <div className="overflow-hidden rounded-lg border bg-muted/20">
                <object data={pdfUrl} type="application/pdf" className="h-[clamp(28rem,60vh,50rem)] w-full">
                  <p className="p-4 text-sm text-muted-foreground">
                    {tr("print-invoice-preview-unavailable")}
                  </p>
                </object>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
