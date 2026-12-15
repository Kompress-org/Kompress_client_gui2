import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { documentsApi, type PreparedInvoice } from "@/documents/api";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceProfileNames } from "@/workspace/workspaceCache";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Separator } from "@/shared/ui/separator";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { Archive, Download, Eye, FileCheck2, FileDown, FileJson, Printer } from "lucide-react";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { InvoiceDataReview } from "@/documents/components/InvoiceDataReview";
import { Hint } from "@/shared/ui/hint";
import { PageHeader } from "@/shared/layout/PageHeader";
import { RefreshButton } from "@/shared/layout/RefreshButton";

export default function PrintPage() {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const profileTree = useWorkspaceResource(session?.profileTree);
  const nav = useNavigate();
  const workspaceProfile = ws.selectedProfileForTable || ws.selectedProfile;
  const workspaceTable = ws.selectedTable;
  // The workspace context is only the initial default; Print keeps its own explicit selection.
  const [profile, setProfile] = useState(workspaceProfile);
  const [table, setTable] = useState(workspaceTable);
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const activeRecord = ws.recordBuffers.find((buffer) => buffer.key === ws.activeRecordBufferKey);
  const initialRecordId = activeRecord?.profile === profile && activeRecord.table === table && !activeRecord.version
    ? String(activeRecord.id ?? "")
    : "";
  const [templates, setTemplates] = useState<InvoiceTemplateSummary[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [recordId, setRecordId] = useState(initialRecordId);
  const [invoiceJson, setInvoiceJson] = useState("");
  const [savedInvoiceJson, setSavedInvoiceJson] = useState("");
  const [loadedRecordId, setLoadedRecordId] = useState("");
  const [loadedTemplateName, setLoadedTemplateName] = useState("");
  const [loadedTemplateVersion, setLoadedTemplateVersion] = useState<number | null>(null);
  const [prepared, setPrepared] = useState<PreparedInvoice | null>(null);
  const preparationRequest = useRef(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [generatedDocumentId, setGeneratedDocumentId] = useState("");
  // What a generated document would be archived with; nothing is archived
  // without the user asking.
  const lastPdf = useRef<Uint8Array | null>(null);
  const generated = useRef<{ profile: string; documentId: number; version: number; pdf: Uint8Array; rendererVersion: string } | null>(null);
  const [archivedEntryId, setArchivedEntryId] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [compilerVersion, setCompilerVersion] = useState("");
  const [compilerMismatch, setCompilerMismatch] = useState("");
  const templateRequest = useRef(0);
  const selectionRef = useRef(`${profile}\n${table}`);

  const availableProfiles = useMemo(
    () => Array.from(new Set([profile, workspaceProfile, ...(profileTree ? workspaceProfileNames(profileTree) : ws.profiles)].filter(Boolean))).sort(),
    [profile, workspaceProfile, profileTree, ws.profiles],
  );

  const compatibleTemplates = useMemo(
    () => templates.filter((template) => canonicalTableName(template.inputTableName) === canonicalTableName(table)),
    [table, templates],
  );
  const selectedTemplate = compatibleTemplates.find((template) => template.templateName === templateName);
  const invoiceReviewData = useMemo(() => {
    try {
      const data = JSON.parse(invoiceJson);
      return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    } catch { return null; }
  }, [invoiceJson]);

  function clearPdfPreview() {
    setPdfBytes(null);
    setPreviewText("");
    setPdfUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return "";
    });
    setCompilerVersion("");
    setCompilerMismatch("");
  }

  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  async function loadTemplates(targetProfile = profile) {
    const request = ++templateRequest.current;
    if (!targetProfile) {
      setTemplates([]);
      setAvailableTables([]);
      return;
    }
    setLoadingTemplates(true);
    setError("");
    try {
      const response = await documentsApi.listEnabledDocumentTemplates(targetProfile);
      if (request !== templateRequest.current) return;
      const next = invoiceTemplatesFromResponse(response);
      const tableNames = Array.from(new Set(next.map((template) => template.inputTableName).filter(Boolean))).sort();
      setTemplates(next);
      setAvailableTables(tableNames);
      setTable((current) => tableNames.includes(current)
        ? current
        : targetProfile === workspaceProfile && tableNames.includes(workspaceTable) ? workspaceTable : tableNames[0] ?? "");
    } catch (cause: any) {
      if (request !== templateRequest.current) return;
      setTemplates([]);
      setAvailableTables([]);
      setTable("");
      setTemplateName("");
      setError(translateError(cause));
    } finally {
      if (request === templateRequest.current) setLoadingTemplates(false);
    }
  }

  useEffect(() => {
    if (session?.isCurrent()) void session.profileTree.fetch().catch(() => undefined);
  }, [session]);

  useEffect(() => {
    if (!profile && availableProfiles[0]) setProfile(availableProfiles[0]);
  }, [availableProfiles, profile]);

  useEffect(() => {
    setTemplateName((current) => compatibleTemplates.some((template) => template.templateName === current)
      ? current
      : compatibleTemplates[0]?.templateName ?? "");
  }, [compatibleTemplates]);

  function resetLoadedInvoice(nextRecordId = "") {
    setRecordId(nextRecordId);
    setInvoiceJson("");
    setSavedInvoiceJson("");
    setLoadedRecordId("");
    setLoadedTemplateName("");
    setLoadedTemplateVersion(null);
    preparationRequest.current += 1;
    setLoadingRecord(false);
    setPrepared(null);
    clearPdfPreview();
    setSuccess("");
    setGeneratedDocumentId("");
  }

  useEffect(() => {
    const selection = `${profile}\n${table}`;
    if (selectionRef.current === selection) return;
    selectionRef.current = selection;
    const automaticRecordId = activeRecord?.profile === profile && activeRecord.table === table && !activeRecord.version
      ? String(activeRecord.id ?? "")
      : "";
    resetLoadedInvoice(automaticRecordId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, table]);

  useEffect(() => {
    void loadTemplates(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  async function selectProfile(value: string) {
    if (value === profile || !await confirmDiscardUnsavedChanges(invoiceJson !== savedInvoiceJson)) return;
    setProfile(value);
    setTable("");
    setTemplates([]);
    setAvailableTables([]);
    setTemplateName("");
    resetLoadedInvoice("");
  }

  async function selectTable(value: string) {
    if (value === table || !await confirmDiscardUnsavedChanges(invoiceJson !== savedInvoiceJson)) return;
    setTable(value);
    const automaticRecordId = activeRecord?.profile === profile && activeRecord.table === value && !activeRecord.version
      ? String(activeRecord.id ?? "")
      : "";
    resetLoadedInvoice(automaticRecordId);
  }

  async function loadRecord() {
    const normalizedId = recordId.trim();
    if (!profile || !table || !normalizedId) { setError(tr("print-invoice-record-required")); return; }
    if (!await confirmDiscardUnsavedChanges(invoiceJson !== savedInvoiceJson)) return;
    if (!session?.isCurrent()) return;
    resetLoadedInvoice(normalizedId);
    const request = preparationRequest.current;
    setLoadingRecord(true);
    setError("");
    try {
      if (!selectedTemplate) throw new Error(tr("print-invoice-template-required"));
      if (!selectedTemplate.templateVersionId) throw new Error(tr("print-invoice-template-version-missing"));
      const result = await documentsApi.prepareInvoiceDocument(
        profile, selectedTemplate.templateName, selectedTemplate.templateVersionId, normalizedId,
      );
      if (!session.isCurrent() || request !== preparationRequest.current) return;
      const json = JSON.stringify(JSON.parse(result.data_json), null, 2);
      setInvoiceJson(json);
      setSavedInvoiceJson(json);
      setPrepared(result);
      setLoadedRecordId(normalizedId);
      setLoadedTemplateName(selectedTemplate.templateName);
      setLoadedTemplateVersion(selectedTemplate.version);
    } catch (cause) {
      if (session.isCurrent() && request === preparationRequest.current) setError(translateError(cause));
    } finally {
      if (request === preparationRequest.current) setLoadingRecord(false);
    }
  }

  async function generateInvoice() {
    if (!profile || !table || !selectedTemplate) { setError(tr("print-invoice-template-required")); return; }
    if (!prepared || !loadedRecordId || loadedRecordId !== recordId.trim()) { setError(tr("print-invoice-load-record-first")); return; }
    if (loadedTemplateName !== selectedTemplate.templateName || loadedTemplateVersion !== selectedTemplate.version) { setError(tr("print-invoice-template-changed")); return; }
    let data: unknown;
    try {
      data = JSON.parse(invoiceJson);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    } catch { setError(tr("print-invoice-json-invalid")); return; }

    setGenerating(true); setError(""); setSuccess("");
    try {
      await compilePdf(JSON.stringify(data));
      if (!selectedTemplate.templateVersionId) throw new Error(tr("print-invoice-template-version-missing"));
      const response = await documentsApi.generateInvoiceDocument(
        profile, selectedTemplate.templateName, selectedTemplate.templateVersionId, JSON.stringify(data), prepared.source_records,
      );
      const documentId = response?.document_id ?? response?.documentId;
      const version = response?.version_number ?? response?.versionNumber;
      setSuccess(tr("print-invoice-generated", { documentId: String(documentId ?? "?"), version: String(version ?? 1) }));
      setGeneratedDocumentId(String(documentId ?? ""));
      setArchivedEntryId("");
      generated.current = documentId ? { profile, documentId: Number(documentId), version: Number(version ?? 1), pdf: lastPdf.current ?? new Uint8Array(), rendererVersion: selectedTemplate.format === "text" ? "" : selectedTemplate.compilerVersion } : null;
      if (generated.current) warnNotArchived();
      setSavedInvoiceJson(invoiceJson);
    } catch (cause: any) {
      setError(translateError(cause));
    } finally { setGenerating(false); }
  }

  function warnNotArchived() {
    toast.warning(tr("legal-archive-not-archived"), { description: tr("legal-archive-not-archived-hint"), action: { label: tr("legal-archive-store"), onClick: () => { void archiveDocument(); } } });
  }

  async function archiveDocument() {
    const document = generated.current;
    if (!document) return;
    try {
      const entry = await legalArchiveApi.archiveStoreDocument(document.profile, document.documentId, document.version, document.pdf, document.rendererVersion);
      setArchivedEntryId(String(entry.id));
      toast.success(tr("legal-archive-stored", { id: String(entry.id) }));
    } catch (cause: any) { setError(translateError(cause)); }
  }

  async function exportJson() {
    if (!invoiceJson) return;
    try {
      const path = await save({ defaultPath: `${invoiceFileStem(table || "invoice", loadedRecordId, invoiceJson)}.json` });
      if (path) await writeTextFile(path, invoiceJson);
    } catch (cause: any) { setError(translateError(cause)); }
  }

  async function renderPdf() {
    if (!selectedTemplate || !invoiceJson) return;
    setRendering(true); setError("");
    try {
      await compilePdf(invoiceJson);
    } catch (cause: any) {
      clearPdfPreview();
      setError(translateError(cause));
    } finally { setRendering(false); }
  }

  async function compilePdf(dataJson: string) {
    if (!selectedTemplate) throw new Error(tr("print-invoice-template-required"));
    if (selectedTemplate.format === "text") {
      // The server renders text itself when it archives, so nothing is sent.
      setPreviewText(await documentsApi.renderTextInvoice(selectedTemplate.sourceCode, dataJson));
      lastPdf.current = new Uint8Array();
      return;
    }
    const response = await documentsApi.renderInvoicePdf(selectedTemplate.sourceCode, dataJson);
    const bytes = Uint8Array.from(response.pdf);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    setPdfUrl((current) => { if (current) URL.revokeObjectURL(current); return url; });
    setPdfBytes(bytes);
    lastPdf.current = bytes;
    setCompilerVersion(response.compiler_version);
    setCompilerMismatch(selectedTemplate.compilerVersion && !response.compiler_version.includes(selectedTemplate.compilerVersion)
      ? tr("print-invoice-compiler-mismatch", { expected: selectedTemplate.compilerVersion, actual: response.compiler_version })
      : "");
  }

  async function savePdf() {
    if (previewText) {
      try {
        const path = await save({ defaultPath: `${invoiceFileStem(table || "invoice", loadedRecordId, invoiceJson)}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] });
        if (path) await writeTextFile(path, previewText);
        if (path && generatedDocumentId && generated.current && !archivedEntryId) warnNotArchived();
      } catch (cause: any) { setError(translateError(cause)); }
      return;
    }
    if (!pdfBytes) return;
    try {
      const path = await save({ defaultPath: `${invoiceFileStem(table || "invoice", loadedRecordId, invoiceJson)}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, pdfBytes);
      if (path && generatedDocumentId && generated.current && !archivedEntryId) warnNotArchived();
    } catch (cause: any) { setError(translateError(cause)); }
  }

  const canGenerateInvoice = !generating
    && !success
    && !!selectedTemplate
    && !!prepared
    && loadedRecordId === recordId.trim()
    && !!invoiceJson
    && loadedTemplateName === selectedTemplate.templateName
    && loadedTemplateVersion === selectedTemplate.version;

  return (
    <PageLayout data-dirty={invoiceJson !== savedInvoiceJson ? "true" : undefined}>
      <PageHeaderRow>
        <PageHeader
          icon={<Printer className="h-6 w-6 text-primary-text" />}
          title={tr("print-invoice-title")}
          hint="print-invoice-subtitle"
        />
        {profile && table && (
          <Badge variant="secondary" className="ml-auto">{profile} / {table}</Badge>
        )}
      </PageHeaderRow>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>{tr("msg-error")}</AlertTitle>
          <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}
      {success && (
        <Alert>
          <FileCheck2 className="h-4 w-4" />
          <AlertTitle>{tr("print-invoice-ready")}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{success}</span>
            {generatedDocumentId && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => nav(`/documents?document=${encodeURIComponent(generatedDocumentId)}`)}
              >
                <Archive />
                {tr("print-invoice-open-archive")}
              </Button>
            )}
            {generatedDocumentId && (archivedEntryId
              ? <Badge variant="secondary">{tr("legal-archive-stored", { id: archivedEntryId })}</Badge>
              : <Button size="sm" onClick={() => { void archiveDocument(); }}><Archive />{tr("legal-archive-store")}</Button>)}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid min-w-0 layout-panels gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">{tr("print-invoice-source-heading")}<Hint id="print-invoice-source-description" /></CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="layout-fields grid gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="invoice-profile">{tr("print-invoice-profile")}</Label>
                <Select
                  value={profile}
                  onValueChange={selectProfile}
                  disabled={availableProfiles.length === 0}
                >
                  <SelectTrigger id="invoice-profile">
                    <SelectValue placeholder={tr("print-invoice-profile-placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableProfiles.map((candidate) => (
                      <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invoice-table">{tr("print-invoice-table")}</Label>
                <Select
                  value={table}
                  onValueChange={selectTable}
                  disabled={!profile || loadingTemplates || availableTables.length === 0}
                >
                  <SelectTrigger id="invoice-table">
                    <SelectValue placeholder={tr("print-invoice-table-placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableTables.map((candidate) => (
                      <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Label htmlFor="invoice-template">{tr("print-invoice-template")}</Label>
                <RefreshButton
                  className="ml-auto"
                  label={tr("gui-refresh")}
                  loading={loadingTemplates}
                  disabled={!profile}
                  onRefresh={loadTemplates}
                />
              </div>
              <Select
                value={templateName}
                onValueChange={async (value) => {
                  if (!await confirmDiscardUnsavedChanges(invoiceJson !== savedInvoiceJson)) return;
                  setTemplateName(value);
                  resetLoadedInvoice(recordId);
                }}
                disabled={!table || loadingTemplates || compatibleTemplates.length === 0}
              >
                <SelectTrigger id="invoice-template">
                  <SelectValue placeholder={tr("print-invoice-template-placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {compatibleTemplates.map((template) => (
                    <SelectItem key={template.templateName} value={template.templateName}>
                      {template.templateName}
                      {" · v"}
                      {template.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!loadingTemplates && compatibleTemplates.length === 0 && (
                <p className="text-xs text-warning-text">
                  {tr("print-invoice-no-compatible-template")}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-record-id" className="flex items-center gap-1.5">{tr("print-invoice-record")}<Hint id="print-invoice-current-record-hint" /></Label>
              <div className="flex gap-2">
                <Input
                  id="invoice-record-id"
                  value={recordId}
                  onChange={(event) => {
                    setRecordId(event.target.value);
                    setSuccess("");
                    setGeneratedDocumentId("");
                  }}
                  placeholder={tr("gui-record-id-e-g-42")}
                  className="font-mono"
                  disabled={loadingRecord || !profile || !table || !selectedTemplate}
                />
                <Button
                  variant="secondary"
                  onClick={loadRecord}
                  disabled={loadingRecord || !selectedTemplate || !recordId.trim()}
                >
                  <FileJson />
                  {loadingRecord ? tr("msg-loading") : tr("print-invoice-load-record")}
                </Button>
              </div>
            </div>
            {prepared && (
              <div className="space-y-2 rounded-lg border bg-muted p-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">
                    {tr("print-invoice-collection-count", { count: String(prepared.collection_rows) })}
                  </Badge>
                  <Badge variant="secondary">
                    {tr("print-invoice-linked-count", { count: String(prepared.linked_records) })}
                  </Badge>
                  <Badge variant="outline">
                    {tr("print-invoice-source-count", { count: String(prepared.source_records.length) })}
                  </Badge>
                </div>
              </div>
            )}
            {loadedRecordId && selectedTemplate && (loadedTemplateName !== selectedTemplate.templateName || loadedTemplateVersion !== selectedTemplate.version) && (
              <p className="text-xs text-warning-text">
                {tr("print-invoice-template-changed")}
              </p>
            )}
            <Separator />
            <Button
              className="w-full"
              onClick={generateInvoice}
              disabled={!canGenerateInvoice}
            >
              <FileCheck2 />
              {generating ? tr("print-invoice-generating") : tr("print-invoice-generate")}
              <Hint id="print-invoice-generate-description" />
            </Button>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-1.5">{tr("print-invoice-data-heading")}<Hint id="print-invoice-data-description" /></CardTitle>
              {loadedRecordId && (
                <Badge variant="outline" className="font-mono">#{loadedRecordId}</Badge>
              )}
              <Button
                className="ml-auto"
                size="sm"
                variant="outline"
                onClick={exportJson}
                disabled={!invoiceJson}
              >
                <Download />
                {tr("print-invoice-export-json")}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {invoiceReviewData && (
              <Disclosure defaultOpen className="space-y-2">
                <DisclosureTrigger className="cursor-pointer text-sm font-medium">
                  {tr("invoice-readable-review")}
                </DisclosureTrigger><DisclosureContent>
                <InvoiceDataReview data={invoiceReviewData} />
              </DisclosureContent></Disclosure>
            )}
            <Label htmlFor="invoice-json-editor">{tr("invoice-exact-json")}</Label>
            <Textarea
              id="invoice-json-editor"
              value={invoiceJson}
              onChange={(event) => {
                setInvoiceJson(event.target.value);
                clearPdfPreview();
                setSuccess("");
                setGeneratedDocumentId("");
              }}
              placeholder={tr("print-invoice-data-placeholder")}
              spellCheck={false}
              className="h-[clamp(18rem,40vh,30rem)] resize-y whitespace-pre font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={renderPdf}
                disabled={rendering || !selectedTemplate || !invoiceJson}
              >
                <Eye />
                {selectedTemplate?.format === "text"
                  ? (rendering ? tr("invoice-rendering-text") : tr("print-invoice-preview-text"))
                  : (rendering ? tr("print-invoice-rendering-pdf") : tr("print-invoice-preview-pdf"))}
              </Button>
              <Button variant="outline" onClick={savePdf} disabled={!pdfBytes && !previewText}>
                <FileDown />
                {selectedTemplate?.format === "text" ? tr("print-invoice-save-text") : tr("print-invoice-save-pdf")}
              </Button>
              {compilerVersion && (
                <span className="ml-auto self-center text-xs text-muted-foreground">{compilerVersion}</span>
              )}
            </div>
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
                <object data={pdfUrl} type="application/pdf" className="h-[clamp(28rem,60vh,50rem)] w-full max-sm:h-[70dvh]">
                  <p className="p-4 text-sm text-muted-foreground">
                    {tr("print-invoice-preview-unavailable")}
                  </p>
                </object>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}
