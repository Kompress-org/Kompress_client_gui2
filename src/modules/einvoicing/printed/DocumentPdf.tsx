import { useEffect, useState } from "react";
import { FileDown, Printer } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { documentsApi } from "@/documents/api";
import { PdfRetry } from "@/documents/components/PdfRetry";
import { DocumentState, readDocument, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import type { TextPdfFile } from "@/documents/useTextPdf";
import { useDocumentPreview } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { PdfViewer, type PdfPrint } from "@/shared/pdf/PdfViewer";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { PrintedInvoice } from "./model";

export type PdfEdition = { document: Pick<PrintedInvoice, "profile_name" | "document_id" | "version_number">; number: string };

/** A copy of a historical text edition. Original files of manual issues are read separately. */
function DocumentPdf({ document: { profile_name: profile, document_id: id, version_number: version }, number }: PdfEdition) {
  const [saved, setSaved] = useState<DocumentSnapshot | null>(null);
  const [error, setError] = useState("");
  const [printer, setPrinter] = useState<PdfPrint | null>(null);
  const { preview, pdf: file, error: previewError, template, templatePending, pdfError, retryPreview } = useDocumentPreview(profile, saved);
  const url = preview?.kind === "draft" ? preview.url : file?.url;
  const failed = error || previewError || pdfError;

  useEffect(() => {
    let current = true;
    setSaved(null); setError("");
    void documentsApi.getDocumentVersion(profile, id, version).then(({ document }) => {
      if (!document || document.document_id !== id || document.version_number !== version) throw new Error(tr("documents-snapshot-not-found"));
      if (document.state !== DocumentState.Finalized) {
        throw new Error(tr("documents-workspace-gone"));
      }
      if (current) setSaved(readDocument(document));
    }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, id, version]);

  async function download({ bytes }: TextPdfFile) {
    setError("");
    try {
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", id, { number })}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, bytes);
    } catch (cause) { setError(translateError(cause)); }
  }
  function print() {
    setError("");
    void printer?.print().catch(() => setError(tr("print-invoice-preview-unavailable")));
  }

  return <div className="grid min-w-0 gap-2">
    {file && saved?.state === DocumentState.Finalized && <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => void download(file)}><FileDown />{tr("print-invoice-save-pdf")}</Button>
      <Button size="sm" variant="outline" disabled={!printer} onClick={print}><Printer />{tr("nav-print")}</Button>
    </div>}
    {retryPreview ? <PdfRetry onRetry={retryPreview} /> : failed && <ErrorAlert>{failed}</ErrorAlert>}
    {!url && !failed && <LoadingStatus label={tr("postman-opening-pdf")} />}
    {file && !templatePending && !template && <FeedbackAlert tone="warning">{tr("documents-template-version-missing")}</FeedbackAlert>}
    {preview?.kind === "text" && file && file.pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(file.pages) })}</FeedbackAlert>}
    {url && <PdfViewer url={url} title={tr("postman-pdf")} allowOutput={saved?.state === DocumentState.Finalized}
      onSave={file && saved?.state === DocumentState.Finalized ? () => download(file) : undefined} onPrintReady={setPrinter} className="h-[60dvh] w-full" />}
  </div>;
}

export function DocumentPdfDialog({ onClose, ...edition }: PdfEdition & { onClose: () => void }) {
  return <Dialog open onOpenChange={visible => { if (!visible) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 overflow-auto sm:max-w-4xl" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{tr("postman-pdf")} · <bdi>{edition.number}</bdi></DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">{tr("outgoing-legacy")}</p>
      <DocumentPdf {...edition} />
    </DialogContent>
  </Dialog>;
}
