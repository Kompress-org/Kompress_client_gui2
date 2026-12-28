import { useEffect, useRef, useState } from "react";
import { FileDown, Printer } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { documentsApi } from "@/documents/api";
import { DocumentState, readDocument, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { useDocumentPreview } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { PdfFullscreenButton } from "@/shared/pdf/PdfFullscreenButton";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { PrintedInvoice } from "./model";

export type PdfEdition = { document: Pick<PrintedInvoice, "profile_name" | "document_id" | "version_number">; number: string };
type FileView = { bytes: Uint8Array<ArrayBuffer>; url: string; pages: number };

/** The PDF of one saved edition. A draft can only be looked at, an issued one also saved and printed. */
export function DocumentPdf({ document: { profile_name: profile, document_id: id, version_number: version }, number }: PdfEdition) {
  const [saved, setSaved] = useState<DocumentSnapshot | null>(null);
  const [file, setFile] = useState<FileView>();
  const [error, setError] = useState("");
  const viewer = useRef<HTMLObjectElement>(null);
  const { preview, error: previewError, template, templatePending } = useDocumentPreview(profile, saved);
  // Wait for the page setup saved with the template.
  const text = preview?.kind === "text" && !templatePending ? preview.text : undefined;
  const failed = error || previewError;

  useEffect(() => {
    let current = true;
    setSaved(null); setError("");
    void documentsApi.getDocumentVersion(profile, id, version).then(({ document }) => {
      if (!document) throw new Error(tr("documents-snapshot-not-found"));
      if (current) setSaved(readDocument(document));
    }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [profile, id, version]);
  useEffect(() => {
    setFile(undefined);
    if (text === undefined) return;
    let current = true;
    void documentsApi.renderTextPdf(text, template?.pdf_layout ?? null).then(({ pdf, pages }) => {
      if (!current) return;
      const bytes = Uint8Array.from(pdf);
      setFile({ bytes, pages, url: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })) });
    }).catch(cause => { if (current) setError(translateError(cause)); });
    return () => { current = false; };
  }, [text, template]);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  async function download({ bytes }: FileView) {
    setError("");
    try {
      const path = await save({ defaultPath: `${invoiceFileStem("invoice", id, { number })}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (path) await writeFile(path, bytes);
    } catch (cause) { setError(translateError(cause)); }
  }
  function print() {
    setError("");
    try {
      const page = viewer.current?.contentWindow;
      if (!page) throw new Error();
      page.print();
    } catch { setError(tr("print-invoice-preview-unavailable")); }
  }

  return <div className="grid min-w-0 gap-2">
    {file && <div className="flex flex-wrap gap-2">
      {saved?.state === DocumentState.Finalized && <>
        <Button size="sm" onClick={() => void download(file)}><FileDown />{tr("print-invoice-save-pdf")}</Button>
        <Button size="sm" variant="outline" onClick={print}><Printer />{tr("nav-print")}</Button>
      </>}
      <PdfFullscreenButton source={file} />
    </div>}
    {failed && <ErrorAlert>{failed}</ErrorAlert>}
    {!file && !failed && <LoadingStatus label={tr("postman-opening-pdf")} />}
    {file && !template && <FeedbackAlert tone="warning">{tr("documents-template-version-missing")}</FeedbackAlert>}
    {file && file.pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(file.pages) })}</FeedbackAlert>}
    {file && <object ref={viewer} data={file.url} type="application/pdf" aria-label={tr("postman-pdf")} className="h-[60dvh] w-full">
      <p className="p-4 text-sm text-muted-foreground">{tr("print-invoice-preview-unavailable")}</p>
    </object>}
  </div>;
}

export function DocumentPdfDialog({ onClose, ...edition }: PdfEdition & { onClose: () => void }) {
  return <Dialog open onOpenChange={visible => { if (!visible) onClose(); }}>
    <DialogContent className="max-h-[94dvh] min-w-0 overflow-auto sm:max-w-4xl" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{tr("postman-pdf")} · <bdi>{edition.number}</bdi></DialogTitle></DialogHeader>
      <DocumentPdf {...edition} />
    </DialogContent>
  </Dialog>;
}
