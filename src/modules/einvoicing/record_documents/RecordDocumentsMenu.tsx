import { Fragment, useImperativeHandle, useState, type Ref } from "react";
import { ChevronDown, FileText, Files } from "lucide-react";
import { DocumentStatus } from "@/documents/components/DocumentStatus";
import { documentStatus } from "@/documents/lib/documentSnapshot";
import { translate as tr } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import { BlockedTemplates } from "../printed/TemplateChoice";
import type { RecordInvoice } from "./api";
import { invoiceActionLabel, invoiceActions, invoiceTitle, type InvoiceAction } from "./model";
import { NoInvoice } from "./NoInvoice";
import { useRecordDocuments, type RecordDocumentsTarget } from "./useRecordDocuments";

/** Opens the menu. False when there is nothing to open it for. */
export type RecordDocumentsHandle = { open: () => boolean };

/** The invoice of a record is one menu. Every document in it prints the current invoice, only the last item issues it. */
export function InvoiceItems({ record, mayIssue, onPick }: {
  record: RecordInvoice; mayIssue: boolean; onPick: (action: InvoiceAction) => void;
}) {
  return <>
    <DropdownMenuLabel className="max-w-72">
      <span className="block truncate"><bdi>{invoiceTitle(record)}</bdi></span>
      <bdi className="block truncate text-xs font-normal text-muted-foreground">{invoiceSummary(record.invoice)}</bdi>
    </DropdownMenuLabel>
    {invoiceActions(record, mayIssue).map(action => <Fragment key={JSON.stringify(action)}>
      {action.kind === "issue" && <DropdownMenuSeparator />}
      <DropdownMenuItem onSelect={() => onPick(action)}>
        {action.kind !== "issue" && <FileText />}
        <bdi className="min-w-0 max-w-64 [overflow-wrap:anywhere]">{invoiceActionLabel(action, record.invoice.templates)}</bdi>
      </DropdownMenuItem>
    </Fragment>)}
    <BlockedTemplates templates={record.invoice.templates} className="max-w-72 p-2 text-sm" />
    {record.open && !mayIssue && <p className="max-w-72 p-2 text-sm text-muted-foreground">{tr("printed-no-right-issue")}</p>}
  </>;
}

export function RecordDocumentsMenu({ ref, target, phone, outlined, disabled }: {
  ref?: Ref<RecordDocumentsHandle>; target: RecordDocumentsTarget; phone?: boolean; outlined?: boolean; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { found, error, load, cancel, pick, use, windows } = useRecordDocuments(target);
  const { documents = [], templates = [] } = found?.own ?? {};

  function show(next: boolean) {
    // A row of the documents table is the document itself.
    if (next && canonicalTableName(target.source.table) === "doc_runs") return target.onOpenDocument(target.source.record);
    setOpen(next);
    if (next) void load(); else cancel();
  }
  useImperativeHandle(ref, () => ({ open: () => { if (!disabled) show(true); return !disabled; } }));

  return <>
    <DropdownMenu open={open} onOpenChange={show}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant={outlined ? "outline" : "ghost"} size={phone ? "icon" : "sm"} className={phone ? "size-10 shrink-0" : outlined ? undefined : "h-7"}
          title={tr("nav-documents")} aria-label={tr("nav-documents")} disabled={disabled}>
          <Files />{!phone && <>{tr("nav-documents")}<ChevronDown /></>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!found && <LoadingStatus className="p-2" label={tr("common-loading")} />}
        {error && <p className="max-w-72 p-2 text-sm text-destructive">{error}</p>}
        {found && !error && <NoInvoice {...found} />}
        {found?.invoices?.invoices.map((record, index) => <div key={record.invoice.record_id}>
          {index > 0 && <DropdownMenuSeparator />}
          <InvoiceItems record={record} mayIssue={!!found.invoices?.may_issue} onPick={action => pick(record, action)} />
        </div>)}
        {documents.length + templates.length > 0 && <>
          {found?.invoices?.followed && <DropdownMenuSeparator />}
          <DropdownMenuLabel>{tr("record-docs-own")}</DropdownMenuLabel>
          {documents.map(({ document, label }) => <DropdownMenuItem key={document.document_id} onSelect={() => target.onOpenDocument(document.document_id)}>
            <Files /><bdi className="min-w-0 max-w-56 truncate">{label}</bdi>
            <DocumentStatus state={documentStatus(document)} archiveEntryId={document.archive_entry_id} />
          </DropdownMenuItem>)}
          {templates.map(template => <DropdownMenuItem key={template.templateVersionId}
            onSelect={event => { event.preventDefault(); void use(template); }}>
            <FileText /><bdi className="min-w-0 max-w-56 truncate">{template.templateName}</bdi>
          </DropdownMenuItem>)}
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    {windows}
  </>;
}
