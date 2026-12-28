import { useEffect, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { translate as tr, translateRefusal } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { PdfFullscreenButton } from "@/shared/pdf/PdfFullscreenButton";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { DocumentSource, type Channel } from "../api";
import { Advanced } from "../Advanced";
import { ProviderCapability } from "./model";

const Source = { Auto: 1, Embedded: 2, Generated: 3 } as const;
type Source = typeof Source[keyof typeof Source];
type FileView = { bytes: Uint8Array<ArrayBuffer>; label?: string; url: string };

export function InvoicePdf({ source, profile, item, channel }: {
  source: DocumentSource; profile: string; item: { id: string; channel: string; provider_document_id: string }; channel?: Channel;
}) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<FileView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  if (!item.provider_document_id || !channel?.capabilities?.includes(ProviderCapability.Pdf)) return null;

  async function load(preference: Source) {
    const current = ++request.current;
    setOpen(true); setBusy(true); setFile(undefined); setError("");
    try {
      const result = await invoke<ArrayBuffer>("einvoicing_pdf", {
        source, preference, target: { profile_name: profile, channel: item.channel, id: item.id },
      });
      if (current !== request.current) return;
      const bytes = new Uint8Array(result, 1);
      const mode = new Uint8Array(result)[0];
      const label = mode === Source.Auto ? undefined : mode === Source.Generated ? "postman-generated"
        : source === DocumentSource.Inbox ? "postman-supplier-pdf" : "postman-own-pdf";
      setFile({ bytes, label, url: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })) });
    } catch (cause) { if (current === request.current) setError(translateRefusal(cause)); }
    finally { if (current === request.current) setBusy(false); }
  }

  async function download(view: FileView) {
    try {
      const defaultPath = tr(source === DocumentSource.Inbox ? "postman-pdf-inbox-file" : "postman-pdf-outbox-file", { id: item.id });
      const path = await save({ defaultPath, filters: [{ name: tr("postman-pdf-filter"), extensions: ["pdf"] }] });
      if (path) await writeFile(path, view.bytes);
    } catch (cause) { setError(translateRefusal(cause)); }
  }

  return <>
    <Button size="sm" variant="outline" onClick={() => load(Source.Auto)}>{tr("postman-open-pdf")}</Button>
    <Dialog open={open} onOpenChange={visible => {
      if (!visible) { request.current++; setOpen(false); setFile(undefined); }
    }}>
      <DialogContent className="max-h-[94dvh] min-w-0 overflow-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>{tr("postman-pdf")}</DialogTitle></DialogHeader>
        {busy && <p>{tr("postman-opening-pdf")}</p>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {file && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {file.label && tr(file.label)}
            <div className="flex items-center gap-2">
              <PdfFullscreenButton source={file} />
              <Button size="sm" onClick={() => download(file)}>{tr("print-invoice-save-pdf")}</Button>
            </div>
          </div>
          <object data={file.url} type="application/pdf" aria-label={tr("postman-pdf")} className="h-[60dvh] w-full">
            {tr("postman-save-help")}
          </object>
        </>}
        <Advanced>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => load(Source.Embedded)}>{tr("postman-embedded-pdf")}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => load(Source.Generated)}>{tr("postman-generated-pdf")}</Button>
          </div>
        </Advanced>
      </DialogContent>
    </Dialog>
  </>;
}
