import { useEffect, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { PdfViewer } from "@/shared/pdf/PdfViewer";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DocumentSource, einvoicingApi, PdfSource, type Channel } from "../api";
import { Advanced } from "../Advanced";
import { ProviderCapability } from "./model";

type FileView = { bytes: Uint8Array<ArrayBuffer>; label?: string; url: string };

export function useInvoicePdf({ source, profile, item }: { source: DocumentSource; profile: string; item: { id: string; channel: string } }) {
  const [file, setFile] = useState<FileView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  async function load(preference: PdfSource) {
    const current = ++request.current;
    setBusy(true); setFile(undefined); setError("");
    try {
      const { bytes, source: mode } = await einvoicingApi.invoicePdf(source, { profile_name: profile, channel: item.channel, id: item.id }, preference);
      if (current !== request.current) return;
      const label = mode === PdfSource.Auto ? undefined : mode === PdfSource.Generated ? "postman-generated"
        : source === DocumentSource.Inbox ? "postman-supplier-pdf" : "postman-own-pdf";
      setFile({ bytes, label, url: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })) });
    } catch (cause) { if (current === request.current) setError(translateRefusal(cause)); }
    finally { if (current === request.current) setBusy(false); }
  }

  function close() { request.current++; setFile(undefined); }

  return { file, busy, error, setError, load, close };
}

/** The PDF with its own Save. `name` is offered for the file. */
export function PdfPane({ pdf: { file, busy, error, setError, load }, name }: { pdf: ReturnType<typeof useInvoicePdf>; name: string }) {
  async function download(view: FileView) {
    try {
      const path = await save({ defaultPath: name, filters: [{ name: tr("postman-pdf-filter"), extensions: ["pdf"] }] });
      if (path) await writeFile(path, view.bytes);
    } catch (cause) { setError(translateRefusal(cause)); }
  }

  return <>
    {busy && <p>{tr("postman-opening-pdf")}</p>}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {file && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {file.label && tr(file.label)}
        <Button size="sm" onClick={() => download(file)}>{tr("print-invoice-save-pdf")}</Button>
      </div>
      <PdfViewer url={file.url} title={tr("postman-pdf")} allowOutput onSave={() => download(file)} className="h-[60dvh] w-full" />
    </>}
    <Advanced>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => load(PdfSource.Embedded)}>{tr("postman-embedded-pdf")}</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => load(PdfSource.Generated)}>{tr("postman-generated-pdf")}</Button>
      </div>
    </Advanced>
  </>;
}

export function InvoicePdf({ source, profile, item, channel }: {
  source: DocumentSource; profile: string; item: { id: string; channel: string; provider_document_id: string }; channel?: Channel;
}) {
  const [open, setOpen] = useState(false);
  const pdf = useInvoicePdf({ source, profile, item });
  if (!item.provider_document_id || !channel?.capabilities?.includes(ProviderCapability.Pdf)) return null;
  return <>
    <Button size="sm" variant="outline" onClick={() => { setOpen(true); void pdf.load(PdfSource.Auto); }}>{tr("postman-open-pdf")}</Button>
    <Dialog open={open} onOpenChange={visible => {
      if (!visible) { pdf.close(); setOpen(false); }
    }}>
      <DialogContent className="max-h-[94dvh] min-w-0 overflow-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>{tr("postman-pdf")}</DialogTitle></DialogHeader>
        <PdfPane pdf={pdf} name={tr(source === DocumentSource.Inbox ? "postman-pdf-inbox-file" : "postman-pdf-outbox-file", { id: item.id })} />
      </DialogContent>
    </Dialog>
  </>;
}
