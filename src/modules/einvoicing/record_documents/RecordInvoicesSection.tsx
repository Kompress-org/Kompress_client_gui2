import { useEffect } from "react";
import { Files, FileText, ReceiptText } from "lucide-react";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import type { RecordInvoice } from "./api";
import { invoiceActionKey, invoiceActionLabel, invoiceActions, invoicesApply, invoiceTitle, type InvoiceAction } from "./model";
import { NoInvoice } from "./NoInvoice";
import { useRecordInvoices, type RecordInvoicesTarget } from "./useRecordInvoices";

function ActionIcon({ action }: { action: InvoiceAction }) {
  if (action.kind === "issue") return <ReceiptText />;
  return action.choice ? <FileText /> : <Files />;
}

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
      {invoiceActions(record, mayIssue).map(action => <Button key={invoiceActionKey(action)} type="button" size="sm"
        variant={action.kind === "issue" ? "default" : "outline"} className="h-7 text-xs [@media(pointer:coarse)]:h-10"
        disabled={disabled} onClick={() => onPick(action)}>
        <ActionIcon action={action} />{invoiceActionLabel(action)}
      </Button>)}
    </div>
  </div>;
}

/** The toolbar menu laid out in the side panel. It reads again whenever `revision` changes.
 * `hasOther` means that the panel lists other documents, so a table without invoices needs no note. */
export function RecordInvoicesSection({ target, revision, disabled, hasOther }: {
  target: RecordInvoicesTarget; revision: string; disabled: boolean; hasOther: boolean;
}) {
  const { found, error, load, pick, windows } = useRecordInvoices(target);
  useEffect(() => { void load(); }, [load, revision]);
  return <>
    {!found && !error && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert descriptionClassName="break-words text-xs">{error}</ErrorAlert>}
    {found && invoicesApply(found, hasOther) && <div className="min-w-0 divide-y rounded-md border">
      {!found.invoices.length && <NoInvoice {...found} />}
      {found.invoices.map(record => <InvoiceCard key={record.invoice.record_id} record={record} mayIssue={found.may_issue}
        disabled={disabled} onPick={action => pick(record, action)} />)}
    </div>}
    {windows}
  </>;
}
