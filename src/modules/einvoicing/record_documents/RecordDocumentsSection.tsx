import { useEffect } from "react";
import { Files, FileText, ReceiptText } from "lucide-react";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { documentStatus } from "@/documents/lib/documentSnapshot";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { BlockedTemplates } from "../printed/TemplateChoice";
import type { RecordInvoice } from "./api";
import { invoiceActionLabel, invoiceActions, invoiceTitle, type InvoiceAction } from "./model";
import { NoInvoice } from "./NoInvoice";
import { useRecordDocuments, type RecordDocumentsTarget } from "./useRecordDocuments";

/** One invoice in the side panel, with the actions the toolbar menu has. */
export function InvoiceCard({ record, mayIssue, disabled, onPick }: {
  record: RecordInvoice; mayIssue: boolean; disabled: boolean; onPick: (action: InvoiceAction) => void;
}) {
  return <div className="min-w-0 space-y-2 px-3 py-2">
    <div className="min-w-0">
      <bdi className="block truncate text-sm font-medium">{invoiceTitle(record)}</bdi>
      <bdi className="block truncate text-xs text-muted-foreground">{invoiceSummary(record.invoice)}</bdi>
    </div>
    <div className="flex flex-wrap gap-1.5">
      {invoiceActions(record, mayIssue).map(action => <Button key={JSON.stringify(action)} type="button" size="sm"
        variant={action.kind === "issue" ? "default" : "outline"} className="h-7 max-w-full text-xs [@media(pointer:coarse)]:h-10"
        disabled={disabled} onClick={() => onPick(action)}>
        {action.kind === "issue" ? <ReceiptText /> : <FileText />}
        <bdi className="min-w-0 truncate">{invoiceActionLabel(action, record.invoice.templates)}</bdi>
      </Button>)}
    </div>
    <BlockedTemplates templates={record.invoice.templates} className="text-xs" />
    {record.open && !mayIssue && <p className="text-xs text-muted-foreground">{tr("printed-no-right-issue")}</p>}
  </div>;
}

/** The toolbar menu laid out in the side panel. It reads again whenever `revision` changes. */
export function RecordDocumentsSection({ target, revision, disabled }: { target: RecordDocumentsTarget; revision: string; disabled: boolean }) {
  const { found, error, load, pick, use, windows } = useRecordDocuments(target);
  const { documents = [], templates = [] } = found?.own ?? {};
  useEffect(() => { void load(); }, [load, revision]);
  return <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
    <div className="flex items-center gap-2">
      <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{tr("record-inspector-tab-documents")}</h3>
      <RefreshButton className="ml-auto" loading={!found} disabled={!found} onRefresh={load} />
    </div>
    {error && <ErrorAlert descriptionClassName="break-words text-xs">{error}</ErrorAlert>}
    {found && <div className="min-w-0 divide-y rounded-md border empty:hidden">
      {!error && <NoInvoice {...found} />}
      {found.invoices?.invoices.map(record => <InvoiceCard key={record.invoice.record_id} record={record} mayIssue={!!found.invoices?.may_issue}
        disabled={disabled} onPick={action => pick(record, action)} />)}
    </div>}
    <div className="flex flex-col items-start gap-1.5">
      {documents.map(({ document, label }) => <Button key={document.document_id} type="button" size="sm" variant="ghost" className="max-w-full"
        disabled={disabled} onClick={() => target.onOpenDocument(document.document_id)}>
        <Files /><bdi className="min-w-0 truncate">{label}</bdi>
        <DocumentStatus state={documentStatus(document)} archiveEntryId={document.archive_entry_id} />
      </Button>)}
      {templates.map(template => <Button key={template.templateVersionId} type="button" size="sm" variant="ghost" className="max-w-full"
        disabled={disabled} onClick={() => void use(template)}>
        <FileText /><bdi className="min-w-0 truncate">{template.templateName}</bdi>
      </Button>)}
    </div>
    {windows}
  </div>;
}
