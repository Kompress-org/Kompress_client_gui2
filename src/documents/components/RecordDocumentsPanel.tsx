import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, FolderOpen, ReceiptText } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { documentsApi } from "@/documents/api";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { documentListStatus, documentProfiles, filterDocumentsForRecord, recordDocumentRoute, type NormalizedRecordDocument } from "@/documents/lib/recordDocuments";
import { useInvoiceSource } from "@/modules/einvoicing/prepared/useInvoiceSource";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Badge } from "@/shared/ui/badge";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree } from "@/workspace/useModuleConfiguration";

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
  const [docs, setDocs] = useState<NormalizedRecordDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState("");
  const docsRequest = useRef(0);
  const active = useWorkspace(ws => ws.selectedProfile);
  const { profile: owner } = documentProfiles(useModuleTree(profile), profile, active);
  const { route: review, browse } = useInvoiceSource(profile, table, recordId, true);
  const loadDocuments = useCallback(async () => {
    if (!owner || !profile || !table || !recordId) {
      setDocs([]);
      setLoadingDocs(false);
      setDocsError("");
      return;
    }
    const req = ++docsRequest.current;
    setLoadingDocs(true);
    setDocsError("");
    try {
      const res = await documentsApi.listDocuments(owner, table, recordId, profile);
      if (req !== docsRequest.current) return;
      const list = Array.isArray(res?.documents) ? res.documents : Array.isArray(res) ? res : [];
      setDocs(filterDocumentsForRecord(list, profile, table, recordId));
    } catch (cause) {
      if (req === docsRequest.current) setDocsError(translateError(cause));
    } finally {
      if (req === docsRequest.current) setLoadingDocs(false);
    }
  }, [owner, profile, recordId, table]);


  useEffect(() => {
    setDocs([]);
    void loadDocuments();
    return () => { docsRequest.current += 1; };
  }, [loadDocuments]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      {/* Generated documents list */}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {tr("record-inspector-tab-documents")}
        </h3>
        <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[11px] leading-none">
          {docs.length}
        </Badge>
        <RefreshButton className="ml-auto" loading={loadingDocs} disabled={loadingDocs} onRefresh={loadDocuments} />
      </div>

      <div className="flex flex-wrap gap-2">
        {review && <Button type="button" size="sm" disabled={disabled || !recordId} onClick={() => onOpenRoute(review)}>
          <ReceiptText />{tr("documents-workspace-review-invoice")}
        </Button>}
        {browse && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onOpenRoute(browse)}>
          <ReceiptText />{tr("documents-workspace-invoices")}
        </Button>}
        <Button type="button" size="sm" variant="outline" disabled={disabled || !recordId}
          onClick={() => onOpenRoute(recordDocumentRoute(profile, table, recordId))}>
          <FolderOpen />{tr("documents-workspace-create")}
        </Button>
      </div>

      {docsError && (
        <ErrorAlert descriptionClassName="break-words text-xs whitespace-pre-wrap">
          {docsError}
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
            const { pendingDraft } = documentListStatus(doc.state, doc.raw.history);
            const route = `/documents?${new URLSearchParams({ profile: owner, document: doc.id })}`;
            return (
              <div key={doc.id} className="space-y-1.5 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <FileText className="size-3.5 shrink-0 text-primary-text" />
                  <span className="font-mono text-xs font-medium">#{doc.id}</span>
                  {doc.templateName && (
                    <span className="min-w-0 truncate text-xs text-muted-foreground">{doc.templateName}</span>
                  )}
                  <span className="ml-auto">
                    <DocumentStatus state={doc.state} archiveEntryId={doc.raw.archive_entry_id} />
                  </span>
                </div>
                {doc.timestamp && (
                  <p className="text-[11px] text-muted-foreground">{formatLocalDateTime(doc.timestamp, "minute")}</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs"
                    disabled={disabled}
                    onClick={() => onOpenRoute(doc.state === "draft" ? `${route}&draft=1` : `${route}&revision=${doc.version}`)}
                  >
                    <ExternalLink className="size-3.5" />
                    {doc.state === "draft" ? tr("documents-workspace-review") : tr("record-documents-open-in-documents")}
                  </Button>
                  {pendingDraft && (
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={disabled} onClick={() => onOpenRoute(`${route}&draft=1`)}>
                      {tr("documents-open-draft")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}
