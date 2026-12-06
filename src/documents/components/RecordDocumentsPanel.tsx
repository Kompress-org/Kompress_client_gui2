import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { Archive, ExternalLink, Eye, FileDown, FileText, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { documentsApi, type InvoiceTemplateFormat } from "@/documents/api";
import { invoiceCollectionParentColumn, invoiceCollectionScopes, projectInvoiceTemplateData, rowFromSearchHit } from "@/documents/lib/invoiceHydration";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { invoiceTemplatesFromResponse, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { filterDocumentsForRecord, type NormalizedRecordDocument } from "@/documents/lib/recordDocuments";
import { EntryKind, legalArchiveApi, type Entry } from "@/modules/legal_archive/api";
import { recordsApi } from "@/records/api";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Placeholder } from "@/shared/layout/Placeholder";
import { formatTemporal } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { moneyIn } from "@/shared/utils/money";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";

type InvoiceSource = { table_name: string; record_id: string };

type PreviewPayload = {
  documentId: string;
  version: number;
  format: InvoiceTemplateFormat;
  pdfUrl: string;
  pdfBytes: Uint8Array | null;
  previewText: string;
  dataJson: string;
  rendererVersion: string;
  archived: boolean;
};

function recordDataFromResponse(response: any): Record<string, unknown> | null {
  const row = response?.row ?? response?.data ?? response;
  const data = row?.data ?? row;
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

const archiveKey = (documentId: unknown, version: unknown) => `${documentId}:${version}`;

export type RecordDocumentsPanelProps = {
  profile: string;
  table: string;
  recordId: string;
  disabled?: boolean;
  onOpenRoute: (path: string) => void;
};

export function RecordDocumentsPanel({
  profile,
  table,
  recordId,
  disabled = false,
  onOpenRoute,
}: RecordDocumentsPanelProps) {
  const session = useWorkspaceSession();
  const [docs, setDocs] = useState<NormalizedRecordDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState("");
  const [archived, setArchived] = useState<Map<string, Entry> | null>(null);
  const [templates, setTemplates] = useState<InvoiceTemplateSummary[]>([]);
  const [selectedTemplateName, setSelectedTemplateName] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [actionError, setActionError] = useState("");
  const [archiving, setArchiving] = useState(false);
  const docsRequest = useRef(0);
  const templatesRequest = useRef(0);
  const previewRequest = useRef(0);

  const compatibleTemplates = useMemo(
    () => templates.filter((template) => canonicalTableName(template.inputTableName) === canonicalTableName(table)),
    [table, templates],
  );

  useEffect(() => {
    setSelectedTemplateName((current) => compatibleTemplates.some((template) => template.templateName === current)
      ? current
      : compatibleTemplates[0]?.templateName ?? "");
  }, [compatibleTemplates]);

  const selectedTemplate = compatibleTemplates.find((template) => template.templateName === selectedTemplateName);

  const clearPreview = useCallback(() => {
    setPreview((current) => {
      if (current?.pdfUrl) URL.revokeObjectURL(current.pdfUrl);
      return null;
    });
  }, []);

  useEffect(() => () => {
    setPreview((current) => {
      if (current?.pdfUrl) URL.revokeObjectURL(current.pdfUrl);
      return null;
    });
  }, []);

  const loadArchive = useCallback(async (targetProfile: string) => {
    try {
      const map = new Map<string, Entry>();
      for (let before = 0; ;) {
        const page = await legalArchiveApi.archiveEntries(targetProfile, EntryKind.Document, before);
        for (const entry of page.entries) {
          try {
            const meta = JSON.parse(entry.metadata_json);
            const key = archiveKey(meta.document_id, meta.version_number);
            if (!map.has(key)) map.set(key, entry);
          } catch {}
        }
        if (!page.has_more) break;
        before = page.next_before_id;
      }
      setArchived(map);
    } catch {
      setArchived(null);
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    if (!profile || !table || !recordId) {
      setDocs([]);
      setDocsError("");
      return;
    }
    const req = ++docsRequest.current;
    setLoadingDocs(true);
    setDocsError("");
    try {
      void loadArchive(profile);
      const res = await documentsApi.listDocuments(profile, table);
      if (req !== docsRequest.current) return;
      const list = Array.isArray(res?.documents) ? res.documents : Array.isArray(res) ? res : [];
      setDocs(filterDocumentsForRecord(list, profile, table, recordId));
    } catch (cause) {
      if (req === docsRequest.current) setDocsError(translateError(cause));
    } finally {
      if (req === docsRequest.current) setLoadingDocs(false);
    }
  }, [loadArchive, profile, recordId, table]);

  const loadTemplates = useCallback(async () => {
    if (!profile || !table) {
      setTemplates([]);
      return;
    }
    const req = ++templatesRequest.current;
    setLoadingTemplates(true);
    try {
      const res = await documentsApi.listEnabledDocumentTemplates(profile);
      if (req !== templatesRequest.current) return;
      setTemplates(invoiceTemplatesFromResponse(res));
    } catch {
      if (req === templatesRequest.current) setTemplates([]);
    } finally {
      if (req === templatesRequest.current) setLoadingTemplates(false);
    }
  }, [profile, table]);

  useEffect(() => {
    setActionError("");
    clearPreview();
    setPreviewOpen(false);
    void loadDocuments();
    return () => { docsRequest.current += 1; };
  }, [clearPreview, loadDocuments]);

  useEffect(() => {
    void loadTemplates();
    return () => { templatesRequest.current += 1; };
  }, [loadTemplates]);

  function isDocArchived(doc: NormalizedRecordDocument): boolean {
    return doc.state === "finalized" || Boolean(archived?.has(archiveKey(doc.id, doc.version)));
  }

  async function previewDocument(doc: NormalizedRecordDocument) {
    const req = ++previewRequest.current;
    setPreviewBusy(true);
    setActionError("");
    clearPreview();
    setPreviewOpen(true);
    try {
      const res = await documentsApi.getDocumentVersion(profile, doc.id, doc.version);
      if (req !== previewRequest.current) return;
      const rawDoc = res?.document ?? res;
      if (!rawDoc || typeof rawDoc !== "object") throw new Error(tr("documents-snapshot-not-found"));
      const rawData = rawDoc.data_json ?? rawDoc.dataJson ?? {};
      const dataJson = typeof rawData === "string" ? rawData : JSON.stringify(rawData);
      const templateVersionId = String(rawDoc.template_version_id ?? rawDoc.templateVersionId ?? "");
      if (!templateVersionId) throw new Error(tr("documents-template-version-missing"));
      const templateResponse: any = await documentsApi.getDocumentTemplate(profile, doc.id, templateVersionId);
      if (req !== previewRequest.current) return;
      const template = templateResponse?.template_version ?? templateResponse?.templateVersion;
      const source = String(template?.source_code ?? template?.sourceCode ?? "");
      if (!source) throw new Error(tr("documents-template-version-missing"));

      if (template?.format === "text") {
        const text = await documentsApi.renderTextInvoice(source, dataJson);
        if (req !== previewRequest.current) return;
        setPreview({
          documentId: doc.id,
          version: doc.version,
          format: "text",
          pdfUrl: "",
          pdfBytes: null,
          previewText: text,
          dataJson,
          rendererVersion: "",
          archived: isDocArchived(doc),
        });
      } else {
        const response = await documentsApi.renderInvoicePdf(source, dataJson);
        if (req !== previewRequest.current) return;
        const bytes = Uint8Array.from(response.pdf);
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        setPreview({
          documentId: doc.id,
          version: doc.version,
          format: "typst",
          pdfUrl: url,
          pdfBytes: bytes,
          previewText: "",
          dataJson,
          rendererVersion: String(template?.renderer_version ?? template?.rendererVersion ?? "").trim(),
          archived: isDocArchived(doc),
        });
      }
    } catch (cause) {
      if (req === previewRequest.current) setActionError(translateError(cause));
    } finally {
      if (req === previewRequest.current) setPreviewBusy(false);
    }
  }

  async function generateAndPreview() {
    if (!selectedTemplate || !recordId || !session?.isCurrent()) return;
    setGenerating(true);
    setActionError("");
    clearPreview();
    try {
      if (!selectedTemplate.templateVersionId) throw new Error(tr("print-invoice-template-version-missing"));
      const [response, details] = await Promise.all([
        recordsApi.getRecord(profile, table, recordId),
        session.profileDetails(profile).fetch(),
      ]);
      if (!session.isCurrent()) return;
      const data = recordDataFromResponse(response);
      if (!data) throw new Error(tr("print-invoice-record-malformed"));
      const actualId = String(data.id ?? response?.row?.id ?? recordId);
      const tableDetails = new Map<string, any>((details?.tables ?? []).map((detail: any) => [canonicalTableName(String(detail.name)), detail]));
      const rawCache = new Map<string, Promise<Record<string, unknown> | null>>();
      const sources = new Map<string, InvoiceSource>();

      const loadRaw = (targetTable: string, targetId: string) => {
        const key = `${targetTable}:${targetId}`;
        const existing = rawCache.get(key);
        if (existing) return existing;
        const pending = recordsApi.getRecord(profile, targetTable, targetId)
          .then(recordDataFromResponse)
          .catch(() => null);
        rawCache.set(key, pending);
        return pending;
      };

      const hydrateLinks = async (
        row: Record<string, unknown>,
        rowTable: string,
        ignoredTarget: string | null,
        depth: number,
        ancestry: ReadonlySet<string>,
      ): Promise<Record<string, unknown>> => {
        const hydrated = { ...row };
        const definition = tableDetails.get(canonicalTableName(rowTable));
        const columns: any[] = definition?.columns ?? [];
        for (const column of columns) {
          const fieldType = String(column?.field_type ?? column?.fieldType ?? "");
          if (fieldType.toLowerCase() === "money") {
            const amount = row[column.name];
            if (amount == null || amount === "") { hydrated[column.name] = null; continue; }
            const currency = String(column.currency ?? "");
            if (typeof amount !== "string" || !/^[A-Z]{3}$/.test(currency)) throw new Error(`Invalid money value or currency for ${rowTable}.${column.name}`);
            hydrated[column.name] = moneyIn(amount, currency);
            continue;
          }
          const link: string | undefined = column.link_target ?? undefined;
          if (!link) continue;
          if (ignoredTarget && canonicalTableName(link) === canonicalTableName(ignoredTarget)) { delete hydrated[column.name]; continue; }
          const linkedId = String(row[column.name] ?? "").trim();
          if (!linkedId || linkedId === "0" || depth >= 4) continue;
          const key = `${link}:${linkedId}`;
          if (ancestry.has(key)) continue;
          const linked = await loadRaw(link, linkedId);
          if (!linked) continue;
          sources.set(key, { table_name: link, record_id: linkedId });
          hydrated[column.name] = await hydrateLinks(linked, link, null, depth + 1, new Set([...ancestry, key]));
        }
        return hydrated;
      };

      const root = await hydrateLinks(data, table, null, 0, new Set([`${table}:${actualId}`]));
      const scopes = invoiceCollectionScopes(selectedTemplate.sourceCode, table);
      const rowsByScope = new Map<string, Array<Record<string, unknown>>>();
      for (const scope of scopes) {
        const childTable = tableDetails.get(canonicalTableName(scope.tableName));
        if (!childTable) continue;
        const childTableName = String(childTable.name);
        const parentColumn = invoiceCollectionParentColumn(childTable, scope.parentTableName);
        if (!parentColumn) continue;
        const parents = scope.parentCollectionPath ? rowsByScope.get(scope.parentCollectionPath) ?? [] : [root];
        const scopeRows: Array<Record<string, unknown>> = [];
        for (const parent of parents) {
          const parentId = String(parent.id ?? "").trim();
          if (!parentId) continue;
          try {
            const result: any = await recordsApi.searchTableByColumn(profile, childTableName, parentColumn, parentId, 501);
            const hits: any[] = result?.hits ?? [];
            const children = (await Promise.all(hits.slice(0, 500).map(async (hit) => {
              const childId = String(hit.id ?? rowFromSearchHit(hit)?.id ?? "").trim();
              if (!childId) return null;
              const child = await loadRaw(childTableName, childId);
              if (!child) return null;
              sources.set(`${childTableName}:${childId}`, { table_name: childTableName, record_id: childId });
              return hydrateLinks(child, childTableName, scope.parentTableName, 0, new Set([`${childTableName}:${childId}`]));
            }))).filter((child): child is Record<string, unknown> => child !== null);
            parent[scope.collectionKey] = children;
            scopeRows.push(...children);
          } catch {}
        }
        rowsByScope.set(scope.collectionPath, scopeRows);
      }

      const projected = projectInvoiceTemplateData(root, selectedTemplate.fieldBindings);
      const dataJson = JSON.stringify(projected);

      let previewText = "";
      let pdfBytes: Uint8Array | null = null;
      let pdfUrl = "";
      if (selectedTemplate.format === "text") {
        previewText = await documentsApi.renderTextInvoice(selectedTemplate.sourceCode, dataJson);
      } else {
        const rendered = await documentsApi.renderInvoicePdf(selectedTemplate.sourceCode, dataJson);
        pdfBytes = Uint8Array.from(rendered.pdf);
        pdfUrl = URL.createObjectURL(new Blob([pdfBytes], { type: "application/pdf" }));
      }

      const generatedRes: any = await documentsApi.generateInvoiceDocument(
        profile,
        table,
        actualId,
        selectedTemplate.templateName,
        selectedTemplate.templateVersionId,
        dataJson,
        [...sources.values()],
      );
      const documentId = String(generatedRes?.document_id ?? generatedRes?.documentId ?? "");
      const version = Number(generatedRes?.version_number ?? generatedRes?.versionNumber ?? 1) || 1;
      setPreview({
        documentId,
        version,
        format: selectedTemplate.format,
        pdfUrl,
        pdfBytes,
        previewText,
        dataJson,
        rendererVersion: selectedTemplate.format === "text" ? "" : selectedTemplate.compilerVersion,
        archived: false,
      });
      setPreviewOpen(true);
      toast.success(tr("print-invoice-generated", { documentId: documentId || "?", version: String(version) }));
      await loadDocuments();
    } catch (cause) {
      setActionError(translateError(cause));
    } finally {
      setGenerating(false);
    }
  }

  async function downloadPreview() {
    if (!preview) return;
    try {
      const stem = `${invoiceFileStem(table || "invoice", preview.documentId || recordId, preview.dataJson)}-v${preview.version}`;
      if (preview.format === "text") {
        const path = await save({ defaultPath: `${stem}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] });
        if (path) await writeTextFile(path, preview.previewText);
      } else if (preview.pdfBytes) {
        const path = await save({ defaultPath: `${stem}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
        if (path) await writeFile(path, preview.pdfBytes);
      }
    } catch (cause) {
      setActionError(translateError(cause));
    }
  }

  async function archivePreview() {
    if (!preview || !preview.documentId || preview.archived) return;
    setArchiving(true);
    setActionError("");
    try {
      const entry = await legalArchiveApi.archiveStoreDocument(
        profile,
        Number(preview.documentId),
        preview.version,
        preview.pdfBytes ?? new Uint8Array(),
        preview.rendererVersion,
      );
      toast.success(tr("legal-archive-stored", { id: String(entry.id) }));
      setPreview((current) => current ? { ...current, archived: true } : null);
      await loadDocuments();
    } catch (cause) {
      setActionError(translateError(cause));
    } finally {
      setArchiving(false);
    }
  }

  if (!recordId) {
    return (
      <div className="p-4">
        <Placeholder className="text-xs">{tr("record-documents-save-first")}</Placeholder>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      {/* Generated documents list */}
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {tr("record-inspector-tab-documents")}
        </h3>
        <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[11px] leading-none">
          {docs.length}
        </Badge>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-auto size-6"
          disabled={loadingDocs}
          aria-label={tr("common-refresh")}
          title={tr("common-refresh")}
          onClick={() => void loadDocuments()}
        >
          <RefreshCw className={`size-3.5 ${loadingDocs ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {(docsError || actionError) && (
        <ErrorAlert descriptionClassName="break-words text-xs whitespace-pre-wrap">
          {docsError || actionError}
        </ErrorAlert>
      )}

      {loadingDocs && docs.length === 0 ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : docs.length === 0 ? (
        <div className="rounded-md border border-dashed bg-muted px-3 py-4 text-center text-xs text-muted-foreground">
          {tr("record-documents-empty")}
        </div>
      ) : (
        <div className="divide-y rounded-md border">
          {docs.map((doc) => {
            const stored = isDocArchived(doc);
            const finalized = doc.state === "finalized";
            return (
              <div key={`${doc.id}:${doc.version}`} className="space-y-1.5 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <FileText className="size-3.5 shrink-0 text-primary-text" />
                  <span className="font-mono text-xs font-medium">#{doc.id}</span>
                  <span className="font-mono text-xs text-muted-foreground">v{doc.version}</span>
                  {doc.templateName && (
                    <span className="min-w-0 truncate text-xs text-muted-foreground">{doc.templateName}</span>
                  )}
                  <Badge variant={stored ? "secondary" : "outline"} className="ml-auto shrink-0 text-[11px]">
                    {tr(stored ? "documents-state-archived" : finalized ? "record-documents-state-finalized" : "documents-state-draft")}
                  </Badge>
                </div>
                {doc.timestamp && (
                  <p className="text-[11px] text-muted-foreground">{formatTemporal(doc.timestamp)}</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs"
                    disabled={previewBusy}
                    onClick={() => void previewDocument(doc)}
                  >
                    <Eye className="size-3.5" />
                    {tr("record-documents-preview")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => onOpenRoute(`/documents?document=${encodeURIComponent(doc.id)}`)}
                  >
                    <ExternalLink className="size-3.5" />
                    {tr("record-documents-open-in-documents")}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-place document generation */}
      <div className="space-y-2 rounded-md border bg-muted p-3">
        <div className="flex items-center gap-1.5">
          <Printer className="size-3.5 text-primary-text" />
          <span className="text-xs font-semibold">{tr("record-documents-generate-heading")}</span>
        </div>
        {loadingTemplates ? (
          <Skeleton className="h-8 w-full" />
        ) : compatibleTemplates.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("record-documents-no-templates")}</p>
        ) : (
          <div className="space-y-2">
            {compatibleTemplates.length === 1 ? (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="truncate font-medium">{compatibleTemplates[0].templateName}</span>
                <Badge variant="outline" className="font-mono text-[11px]">v{compatibleTemplates[0].version}</Badge>
              </div>
            ) : (
              <Select value={selectedTemplateName} onValueChange={setSelectedTemplateName} disabled={generating || disabled}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder={tr("print-invoice-template-placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {compatibleTemplates.map((template) => (
                    <SelectItem key={template.templateName} value={template.templateName}>
                      {template.templateName} · v{template.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button
              type="button"
              size="sm"
              className="h-8 w-full text-xs"
              disabled={!selectedTemplate || generating || disabled}
              onClick={() => void generateAndPreview()}
            >
              <FileText className="size-3.5" />
              {generating ? tr("print-invoice-generating") : tr("record-documents-generate-action")}
            </Button>
          </div>
        )}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto p-0 text-xs"
          onClick={() => onOpenRoute("/print")}
        >
          {tr("record-documents-advanced-print")}
        </Button>
      </div>

      {/* Preview Dialog */}
      <Dialog open={previewOpen} onOpenChange={(open) => { setPreviewOpen(open); if (!open) clearPreview(); }}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-4xl flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>{tr("record-documents-preview")}</span>
              {preview?.documentId && (
                <Badge variant="outline" className="font-mono text-xs">#{preview.documentId} · v{preview.version}</Badge>
              )}
              {preview?.archived && (
                <Badge variant="secondary" className="text-xs">{tr("documents-state-archived")}</Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          {actionError && <ErrorAlert descriptionClassName="whitespace-pre-wrap text-xs">{actionError}</ErrorAlert>}
          {previewBusy && <Skeleton className="h-[420px] w-full" />}
          {preview && preview.format === "text" && (
            <pre className="min-h-0 flex-1 overflow-auto whitespace-pre rounded-lg border bg-muted p-3 font-mono text-xs">
              {preview.previewText}
            </pre>
          )}
          {preview && preview.pdfUrl && (
            <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted">
              <object data={preview.pdfUrl} type="application/pdf" className="h-[clamp(24rem,65vh,48rem)] w-full">
                <p className="p-4 text-sm text-muted-foreground">{tr("print-invoice-preview-unavailable")}</p>
              </object>
            </div>
          )}
          {preview && (
            <div className="flex flex-wrap items-center gap-2 border-t pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void downloadPreview()}>
                <FileDown className="size-4" />
                {tr("record-documents-download")}
              </Button>
              {archived !== null && preview.documentId && !preview.archived && (
                <Button type="button" variant="outline" size="sm" disabled={archiving} onClick={() => void archivePreview()}>
                  <Archive className="size-4" />
                  {tr("legal-archive-store")}
                </Button>
              )}
              {preview.documentId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  onClick={() => {
                    setPreviewOpen(false);
                    onOpenRoute(`/documents?document=${encodeURIComponent(preview.documentId)}`);
                  }}
                >
                  <ExternalLink className="size-4" />
                  {tr("record-documents-open-in-documents")}
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
