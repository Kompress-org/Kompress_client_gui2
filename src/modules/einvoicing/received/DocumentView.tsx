import { useEffect, useState } from "react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { DocumentSource, einvoicingApi, OriginalFile, PdfSource, type Channel, type ReceivedDocument } from "../api";
import { EvidenceFile } from "../postman/EvidenceFile";
import { PdfPane, useInvoicePdf } from "../postman/InvoicePdf";
import { ReadableInvoice } from "./readable/ReadableInvoice";
import { fileStem } from "./saving";
import { Page, PdfAccess, pdfAccess } from "./state";

/** One received document as its PDF, as a text anybody can read and as the original XML. Without a PDF the readable one takes its place. */
export function DocumentView({ profile, item, channel, page: first, onClose }: {
  profile: string; item: ReceivedDocument; channel?: Channel; page: Page; onClose: () => void;
}) {
  const [access] = useState(() => pdfAccess(item, channel));
  const [page, setPage] = useState<Page>(first === Page.Pdf && access === PdfAccess.None ? Page.Readable : first);
  const [xml, setXml] = useState<string>();
  const [error, setError] = useState("");
  const pdf = useInvoicePdf({ source: DocumentSource.Inbox, profile, item });
  const showsPdf = page === Page.Pdf;
  const needsXml = !showsPdf || !!pdf.error;
  useEffect(() => {
    if (showsPdf && !pdf.file && !pdf.busy) void pdf.load(PdfSource.Auto);
  }, [showsPdf]);
  useEffect(() => {
    if (!needsXml || xml !== undefined) return;
    let current = true;
    void einvoicingApi.originalFile(OriginalFile.Inbox, { profile_name: profile, channel: item.channel, id: item.id })
      .then(content => { if (current) setXml(content); }, cause => { if (current) setError(translateRefusal(cause)); });
    return () => { current = false; };
  }, [needsXml, profile, item.channel, item.id]);

  const original = error ? <ErrorAlert>{error}</ErrorAlert> : xml === undefined ? <LoadingStatus label={tr("common-loading")} /> : undefined;
  return <Dialog open onOpenChange={visible => { if (!visible) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 grid-cols-1 overflow-auto text-sm sm:max-w-4xl" aria-describedby={undefined}>
      <DialogHeader><DialogTitle><bdi>{tr("postman-invoice-caption", {
        number: item.document_id || tr("postman-no-number"), supplier: item.supplier_name || tr("postman-no-supplier"),
      })}</bdi></DialogTitle></DialogHeader>
      <Tabs value={page} onValueChange={value => setPage(value as Page)} className="min-w-0">
        <TabsList aria-label={tr("postman-pdf")}>
          {access !== PdfAccess.None && <TabsTrigger value={Page.Pdf}>PDF</TabsTrigger>}
          <TabsTrigger value={Page.Readable}>{tr("received-readable")}</TabsTrigger>
          <TabsTrigger value={Page.Xml}>XML</TabsTrigger>
        </TabsList>
        <TabsContent value={Page.Pdf} className="grid min-w-0 grid-cols-1 gap-3">
          <PdfPane pdf={pdf} name={`${fileStem(item)}.pdf`} />
          {pdf.error && <>
            <FeedbackAlert>{tr("received-pdf-failed")}</FeedbackAlert>
            {original ?? <ReadableInvoice xml={xml!} />}
          </>}
        </TabsContent>
        <TabsContent value={Page.Readable} className="grid min-w-0 grid-cols-1 gap-3">
          {access === PdfAccess.None && <FeedbackAlert>{tr("received-pdf-none")}</FeedbackAlert>}
          {original ?? <ReadableInvoice xml={xml!} />}
        </TabsContent>
        <TabsContent value={Page.Xml} className="grid min-w-0 grid-cols-1 gap-3">
          {original ?? <>
            <EvidenceFile name={fileStem(item)} data={new TextEncoder().encode(xml!)} label="einvoicing-export-xml" />
            <pre className="max-h-[65dvh] overflow-auto rounded-md border p-3 text-xs break-all whitespace-pre-wrap">{xml}</pre>
          </>}
        </TabsContent>
      </Tabs>
    </DialogContent>
  </Dialog>;
}
