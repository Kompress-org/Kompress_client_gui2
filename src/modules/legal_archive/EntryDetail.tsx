import { useEffect, useMemo, useState } from "react";
import { translate as tr, useTranslation } from "@/i18n";
import { PdfFullscreenButton } from "@/shared/pdf/PdfFullscreenButton";
import { formatLocalDateTime, formatTemporal } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import type { Entry } from "./api";

const textual = (mediaType: string) => mediaType.startsWith("text/") || mediaType.endsWith("/xml") || mediaType.endsWith("+xml");

function prettyMetadata(metadata: string) {
  try { return JSON.stringify(JSON.parse(metadata), null, 2); } catch { return metadata; }
}

export function EntryDetail({ entry, onSave, onClose, busy = false }: { entry: Entry; onSave: (entry: Entry) => void; onClose: () => void; busy?: boolean }) {
  useTranslation();
  const [showMetadata, setShowMetadata] = useState(false);
  const [pdfUrl, setPdfUrl] = useState("");
  const isPdf = entry.media_type === "application/pdf";
  const metadata = entry.metadata_json.trim();
  const hasMetadata = metadata !== "" && metadata !== "{}";
  const text = useMemo(() => textual(entry.media_type) ? new TextDecoder().decode(Uint8Array.from(entry.content)) : "", [entry]);

  useEffect(() => {
    setShowMetadata(false);
    if (!isPdf) { setPdfUrl(""); return; }
    const url = URL.createObjectURL(new Blob([Uint8Array.from(entry.content)], { type: entry.media_type }));
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [entry, isPdf]);

  return <section className="grid gap-2 rounded-md border p-3 max-sm:grid-cols-1">
    <div className="flex flex-wrap items-center gap-3"><h2 className="font-semibold max-sm:break-all">{entry.title}</h2>
      <span className="text-xs text-muted-foreground max-sm:break-all">SHA-256 {entry.content_sha256}</span>
      {entry.retain_until && <span className="text-xs text-muted-foreground">{tr("legal-archive-retain-until", { date: formatTemporal(entry.retain_until) })}</span>}
      <span className="text-xs text-muted-foreground">{tr("legal-archive-archived-at", { date: formatLocalDateTime(entry.archived_at) })}</span>
      {entry.archived_by && <span className="text-xs text-muted-foreground">{tr("legal-archive-archived-by", { user: entry.archived_by })}</span>}
      <Button size="sm" className="ml-auto" disabled={busy} onClick={() => onSave(entry)}>{tr("legal-archive-save")}</Button>
      {isPdf && pdfUrl && <PdfFullscreenButton source={{ url: pdfUrl }} />}
      <Button size="sm" variant="outline" onClick={onClose}>{tr("legal-archive-close")}</Button></div>
    {hasMetadata && <div className="grid gap-1 max-sm:grid-cols-1">
      <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setShowMetadata(shown => !shown)}>
        {tr(showMetadata ? "legal-archive-hide-metadata" : "legal-archive-show-metadata")}</Button>
      {showMetadata && <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs">{prettyMetadata(metadata)}</pre>}
    </div>}
    {isPdf && pdfUrl && <iframe title={entry.title} src={pdfUrl} className="h-[32rem] w-full rounded-md border bg-background max-sm:h-[65dvh]" />}
    {textual(entry.media_type) && <pre className="max-h-96 overflow-auto rounded-md bg-muted p-2 text-xs">{text}</pre>}
  </section>;
}
