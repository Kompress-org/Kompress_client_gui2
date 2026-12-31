import { useEffect, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { TemplateWarnings } from "@/documents/components/TemplateWarnings";
import { invoiceFileStem } from "@/documents/lib/invoiceIdentity";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { PdfViewer } from "@/shared/pdf/PdfViewer";
import type { PreparedInvoice } from "../api";
import type { Archived, FileKind, Files } from "./files";

/** Whether the archive had no original and this one was made from its frozen data. */
export function isCopy(files: Files | Archived, kind: FileKind) {
  return "derivedPdf" in files && (kind === "pdf" ? files.derivedPdf : files.derivedXml);
}

export async function download(invoice: PreparedInvoice, files: Files | Archived, kind: FileKind, prefix = "invoice") {
  const stem = invoiceFileStem(prefix, invoice.record_id, invoice);
  const path = await save({
    defaultPath: stem + (isCopy(files, kind) ? "-copy." : ".") + kind,
    filters: [{ name: kind.toUpperCase(), extensions: [kind] }],
  });
  if (path) await writeFile(path, kind === "pdf" ? files.pdf : new TextEncoder().encode(files.xml));
}

function Pdf({ bytes, onDownload }: { bytes: Files["pdf"]; onDownload: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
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
    {files.warnings && <TemplateWarnings warnings={files.warnings} />}
    {files.pages !== undefined && files.pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(files.pages) })}</FeedbackAlert>}
    <Pdf bytes={files.pdf} onDownload={onDownload} />
  </>;
}
