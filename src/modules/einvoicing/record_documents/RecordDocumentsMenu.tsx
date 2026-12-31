import { Fragment, useImperativeHandle, useState, type Ref } from "react";
import { ChevronDown, FileText, Files } from "lucide-react";
import { translate as tr } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import type { RecordInvoice } from "./api";
import { invoiceActionKey, invoiceActionLabel, invoiceActions, invoicesApply, invoiceTitle, type InvoiceAction } from "./model";
import { NoInvoice } from "./NoInvoice";
import { useRecordInvoices, type RecordInvoicesTarget } from "./useRecordInvoices";

export type RecordDocumentsHandle = { open: () => void };

/** The invoice of a record is one menu. Every document in it prints the current invoice, only the last item issues it. */
export function InvoiceItems({ record, mayIssue, onPick }: {
  record: RecordInvoice; mayIssue: boolean; onPick: (action: InvoiceAction) => void;
}) {
  return <>
    <DropdownMenuLabel className="max-w-72">
      <span className="block truncate"><bdi>{invoiceTitle(record)}</bdi></span>
      <bdi className="block truncate text-xs font-normal text-muted-foreground">{invoiceSummary(record.invoice)}</bdi>
    </DropdownMenuLabel>
    {invoiceActions(record, mayIssue).map(action => <Fragment key={invoiceActionKey(action)}>
      {action.kind === "issue" && <DropdownMenuSeparator />}
      <DropdownMenuItem onSelect={() => onPick(action)}>
        {action.kind === "print" && (action.choice ? <FileText /> : <Files />)}{invoiceActionLabel(action)}
      </DropdownMenuItem>
    </Fragment>)}
  </>;
}

/** `onOther` opens the documents a table has templates of its own for. */
export function RecordDocumentsMenu({ ref, target, phone, disabled, onOther }: {
  ref?: Ref<RecordDocumentsHandle>; target: RecordInvoicesTarget; phone: boolean; disabled: boolean; onOther?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { found, error, load, cancel, pick, windows } = useRecordInvoices(target);
  const shown = found && invoicesApply(found, !!onOther) ? found : undefined;

  function show(next: boolean) {
    setOpen(next);
    if (!next) { cancel(); return; }
    void load().then(result => {
      // A table that makes no invoices goes straight to its own documents.
      if (result && !invoicesApply(result, !!onOther)) { setOpen(false); onOther?.(); }
    });
  }
  useImperativeHandle(ref, () => ({ open: () => { if (!disabled) show(true); } }));

  return <>
    <DropdownMenu open={open} onOpenChange={show}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size={phone ? "icon" : "sm"} className={phone ? "size-10 shrink-0" : "h-7"}
          title={tr("nav-documents")} aria-label={tr("nav-documents")} disabled={disabled}>
          <Files />{!phone && <>{tr("nav-documents")}<ChevronDown /></>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!shown && !error && <LoadingStatus className="p-2" label={tr("common-loading")} />}
        {error && <p className="max-w-72 p-2 text-sm text-destructive">{error}</p>}
        {shown && !shown.invoices.length && <NoInvoice {...shown} />}
        {shown?.invoices.map((record, index) => <div key={record.invoice.record_id}>
          {index > 0 && <DropdownMenuSeparator />}
          <InvoiceItems record={record} mayIssue={shown.may_issue} onPick={action => pick(record, action)} />
        </div>)}
        {onOther && (shown || error) && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onOther}>{tr("record-docs-other")}</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    {windows}
  </>;
}
