import { useEffect, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { Download, Eye } from "lucide-react";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { PdfViewer } from "@/shared/pdf/PdfViewer";
import { Button } from "@/shared/ui/button";
import type { PreparedInvoice } from "../api";
import type { Archived, FileKind, Files, Review } from "./files";

function pdfBytes(pdf: Files["pdf"]) {
  return pdf instanceof Uint8Array ? pdf : Uint8Array.from(pdf);
}

export async function download(invoice: PreparedInvoice, files: Review | Archived, kind: FileKind) {
  const copy = "derivedPdf" in files && (kind === "pdf" ? files.derivedPdf : files.derivedXml);
  const stem = invoiceFileStem("invoice", invoice.record_id, invoice);
  const path = await save({
    defaultPath: stem + (copy ? "-copy." : ".") + kind,
    filters: [{ name: kind.toUpperCase(), extensions: [kind] }],
  });
  if (path) await writeFile(path, kind === "pdf" ? pdfBytes(files.pdf) : new TextEncoder().encode(files.xml));
}

export function FileActions({ files, busy, onFile }: {
  files?: Review | Archived; busy: boolean; onFile: (kind: FileKind, save: boolean) => void;
}) {
  return <div className="flex flex-wrap gap-2">
    {(["pdf", "xml"] as const).map(kind => {
      const pdf = kind === "pdf";
      const available = !!files?.[kind].length;
      const draft = files && "preview" in files;
      const copy = files && "derivedPdf" in files && (pdf ? files.derivedPdf : files.derivedXml);
      return <div key={kind} className="grid gap-1">
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onFile(kind, false)}>
            <Eye />{tr(pdf ? "outgoing-preview-pdf" : "outgoing-preview-xml")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onFile(kind, true)}>
            <Download />{tr(pdf ? "outgoing-download-pdf" : "outgoing-download-xml")}
          </Button>
        </div>
        {files && !(pdf && files.pdfPending) && (available
          ? <span className="text-xs text-muted-foreground">{tr(draft ? "outgoing-draft" : copy ? "outgoing-copy" : "outgoing-original")}</span>
          : <p className="text-xs text-warning-text">{tr(pdf ? "outgoing-no-pdf" : "outgoing-no-xml")} <bdi>{pdf ? files.pdfUnavailable : files.xmlUnavailable}</bdi></p>)}
        {pdf && available && draft && files.pdfRenderFailed && <p role="status" className="max-w-sm text-xs text-warning-text">{files.pdfUnavailable}</p>}
      </div>;
    })}
  </div>;
}

function Pdf({ bytes, onDownload }: { bytes: Files["pdf"]; onDownload: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(new Blob([pdfBytes(bytes)], { type: "application/pdf" }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [bytes]);
  return url && <PdfViewer url={url} title={tr("postman-pdf")} allowOutput onSave={onDownload} className="h-[55dvh] w-full" />;
}

export function FilePreview({ files, kind, onDownload }: {
  files: Files; kind?: FileKind; onDownload: () => void;
}) {
  if (kind === "xml" && files.xml) return <pre className="max-h-[55dvh] overflow-auto whitespace-pre-wrap rounded-md border bg-muted p-2 text-xs">{files.xml}</pre>;
  if (kind !== "pdf" || !files.pdf.length) return null;
  return <>
    {files.pages && files.pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(files.pages) })}</FeedbackAlert>}
    <Pdf bytes={files.pdf} onDownload={onDownload} />
  </>;
}
