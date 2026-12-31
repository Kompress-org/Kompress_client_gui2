import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ChevronDown, FileText, Files } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { invoiceSummary } from "../prepared/PreparedInvoices";
import type { OpenTemplates } from "../printed/TemplateChoice";
import { recordDocumentsApi, type DocumentChoice, type RecordInvoice, type RecordInvoices, type RecordSource } from "./api";
import { DocumentWindow } from "./DocumentWindow";
import { IssueInvoice } from "./IssueInvoice";
import { conditionText, documentKey, documentLabel, invoiceState, readyDocuments } from "./model";

export type RecordDocumentsHandle = { open: () => void };

/** The invoice of a record is one menu. Every document in it prints the current invoice, only the last item issues it. */
export function InvoiceItems({ record, mayIssue, onPrint, onIssue }: {
  record: RecordInvoice; mayIssue: boolean; onPrint: (choice?: DocumentChoice) => void; onIssue: () => void;
}) {
  const { invoice, open } = record;
  return <>
    <DropdownMenuLabel className="max-w-72">
      <span className="block truncate"><bdi>{[invoice.number || tr("postman-no-number"), invoiceState(record)].filter(Boolean).join(" · ")}</bdi></span>
      <bdi className="block truncate text-xs font-normal text-muted-foreground">{invoiceSummary(invoice)}</bdi>
    </DropdownMenuLabel>
    {readyDocuments(record).map(choice => <DropdownMenuItem key={documentKey(choice)} onSelect={() => onPrint(choice)}>
      <FileText />{documentLabel(choice)}
    </DropdownMenuItem>)}
    <DropdownMenuItem onSelect={() => onPrint()}><Files />{tr("record-docs-choose")}</DropdownMenuItem>
    {open && mayIssue && <>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onIssue}>{tr("record-docs-issue")}</DropdownMenuItem>
    </>}
  </>;
}

/** Says what the record still needs before a connection makes its invoice. */
export function NoInvoice({ followed, conditions }: Pick<RecordInvoices, "followed" | "conditions">) {
  return <div className="max-w-72 space-y-1 p-2 text-sm">
    <p>{tr(followed ? "record-docs-none" : "record-docs-not-followed")}</p>
    {conditions.length > 0 && <>
      <p className="text-muted-foreground">{tr("record-docs-needs")}</p>
      <ul className="list-inside list-disc">{conditions.map(condition => conditionText(condition))
        .map(text => <li key={text}><bdi>{text}</bdi></li>)}</ul>
    </>}
  </div>;
}

/** `profile` holds the invoices. `onOther` opens the documents a table has templates of its own for. */
export function RecordDocumentsMenu({ ref, profile, source, phone, disabled, openTemplates, onOther, onOpenInvoice, onIssued }: {
  ref?: Ref<RecordDocumentsHandle>; profile: string; source: RecordSource; phone: boolean; disabled: boolean;
  openTemplates: OpenTemplates; onOther?: () => void; onOpenInvoice: (table: string, record: string) => void; onIssued: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<RecordInvoices>();
  const [error, setError] = useState("");
  const [shown, setShown] = useState<{ record: RecordInvoice; choice?: DocumentChoice }>();
  const [issuing, setIssuing] = useState<RecordInvoice>();
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  function show(next: boolean) {
    const id = ++request.current;
    setOpen(next);
    if (!next) return;
    setFound(undefined);
    setError("");
    recordDocumentsApi.list(profile, source).then(result => {
      if (request.current !== id) return;
      // A table that makes no invoices goes straight to its own documents.
      if (!result.followed && onOther) { setOpen(false); onOther(); }
      else setFound(result);
    }, cause => { if (request.current === id) setError(translateError(cause)); });
  }
  useImperativeHandle(ref, () => ({ open: () => { if (!disabled) show(true); } }));
  // The record stays open in its tab, so its windows close before the person leaves it.
  function close() { setShown(undefined); setIssuing(undefined); }
  function openInvoice({ invoice }: RecordInvoice) {
    if (!found) return;
    close();
    onOpenInvoice(found.table_name, invoice.record_id);
  }
  const templates = openTemplates && ((year: string) => { close(); openTemplates(year); });

  return <>
    <DropdownMenu open={open} onOpenChange={show}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size={phone ? "icon" : "sm"} className={phone ? "size-10 shrink-0" : "h-7"}
          title={tr("nav-documents")} aria-label={tr("nav-documents")} disabled={disabled}>
          <Files />{!phone && <>{tr("nav-documents")}<ChevronDown /></>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!found && !error && <LoadingStatus className="p-2" label={tr("common-loading")} />}
        {error && <p className="max-w-72 p-2 text-sm text-destructive">{error}</p>}
        {found && !found.invoices.length && <NoInvoice {...found} />}
        {found?.invoices.map((record, index) => <div key={record.invoice.record_id}>
          {index > 0 && <DropdownMenuSeparator />}
          <InvoiceItems record={record} mayIssue={found.may_issue}
            onPrint={choice => setShown({ record, choice })} onIssue={() => setIssuing(record)} />
        </div>)}
        {onOther && (found || error) && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onOther}>{tr("record-docs-other")}</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    {shown && <DocumentWindow profile={profile} record={shown.record} initial={shown.choice} openTemplates={templates}
      onOpenInvoice={() => openInvoice(shown.record)} onClose={close} />}
    {issuing && <IssueInvoice profile={profile} record={issuing} openTemplates={templates}
      onOpenInvoice={() => openInvoice(issuing)} onClose={close}
      onIssued={() => { close(); onIssued(); }} />}
  </>;
}
