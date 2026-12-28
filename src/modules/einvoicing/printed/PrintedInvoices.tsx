import { useMemo } from "react";
import { translate as tr } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { DraftKind, einvoicingApi, type Channel } from "../api";
import { invoiceSummary, useInvoicePages } from "../prepared/PreparedInvoices";
import { useInvoiceAction } from "../useInvoiceAction";
import type { PdfEdition } from "./DocumentPdf";
import type { ClosedInvoice } from "./model";

export function usePrintedInvoices(profile: string, setup?: Channel) {
  return useInvoicePages(useMemo(() => profile && setup
    ? (before: string) => einvoicingApi.printedInvoices(profile, before) : undefined, [profile, setup]));
}

type Actions = { openPdf: (edition: PdfEdition) => void; createDraft: (record: string, kind: DraftKind) => Promise<void> };

export function PrintedLine({ closed: { invoice, document, draft_kinds }, openPdf, createDraft }: Actions & { closed: ClosedInvoice }) {
  const { busy, error, run } = useInvoiceAction();
  if (!invoice) return null;
  return <div className="flex flex-wrap items-center gap-3 rounded-md border p-2 text-sm">
    <bdi className="font-medium">{invoice.number || tr("postman-no-number")}</bdi>
    <bdi className="min-w-0">{invoiceSummary(invoice)}</bdi>
    {document && <time dateTime={document.issued_at}>{formatLocalDateTime(document.issued_at)}</time>}
    {busy && <LoadingStatus label={tr("common-loading")} />}
    {error && <ErrorAlert className="basis-full">{error}</ErrorAlert>}
    {document && <Button size="sm" variant="outline" onClick={() => openPdf({ document, number: invoice.number })}>{tr("printed-open")}</Button>}
    {draft_kinds.map(kind => <Button key={kind} size="sm" variant="outline" disabled={busy}
      onClick={() => run(() => createDraft(invoice.record_id, kind))}>
      {tr(kind === DraftKind.CreditNote ? "einvoicing-new-credit" : "einvoicing-new-correction")}
    </Button>)}
  </div>;
}

/** The invoices issued only as PDF. They never appear among the deliveries. */
export function PrintedInvoices({ pages: { invoices, older, loading, error, load }, ...actions }: Actions & {
  pages: ReturnType<typeof usePrintedInvoices>;
}) {
  return <section className="grid min-w-0 grid-cols-1 gap-2">
    <h2 className="text-lg font-semibold">{tr("printed-list")}</h2>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!loading && !error && !invoices.length && <p className="text-sm text-muted-foreground">{tr("printed-list-empty")}</p>}
    {invoices.map(closed => <PrintedLine key={closed.invoice?.record_id} closed={closed} {...actions} />)}
    {older !== "0" && <Button size="sm" variant="outline" className="justify-self-start" disabled={loading}
      onClick={() => load(older)}>{tr("gui-load-more")}</Button>}
  </section>;
}
