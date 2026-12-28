import { useEffect, useState } from "react";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type TextPdfLayout } from "@/documents/api";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { PdfFullscreenButton } from "@/shared/pdf/PdfFullscreenButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

/** Real paper sizes in millimetres, portrait. */
const PAPER_MM = { a4: [210, 297], letter: [215.9, 279.4] } as const;

/** PDF page settings for a text document, with a live preview of `text`. */
export function TextPdfLayoutEditor({ text, layout, onChange, disabled }: {
  text: string;
  layout: TextPdfLayout;
  onChange: (update: (layout: TextPdfLayout) => TextPdfLayout) => void;
  disabled?: boolean;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [pages, setPages] = useState(0);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => { setUrl(""); setPages(0); }, [text]);

  useEffect(() => {
    let cancelled = false;
    setError("");
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const rendered = await documentsApi.renderTextPdf(text, layout);
          if (cancelled) return;
          setPages(rendered.pages);
          setUrl(URL.createObjectURL(new Blob([Uint8Array.from(rendered.pdf)], { type: "application/pdf" })));
        } catch (cause) {
          if (cancelled) return;
          setUrl(""); setPages(0); setError(translateError(cause));
        }
      })();
    }, 500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [text, layout]);

  const [shortSide, longSide] = PAPER_MM[layout.paper];
  const [width, height] = layout.orientation === "landscape" ? [longSide, shortSide] : [shortSide, longSide];

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("text-pdf-paper-size", { paper: layout.paper === "a4" ? "A4" : "Letter", width: String(width), height: String(height) })}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Label className="space-y-1">{tr("text-template-pdf-size")}
          <Input type="number" min={6} max={24} step={1} value={layout.font_size_pt} disabled={disabled} onChange={(event) => onChange((current) => ({ ...current, font_size_pt: Number(event.target.value) }))} />
        </Label>
        <Label className="space-y-1">{tr("text-template-pdf-paper")}
          <Select value={layout.paper} disabled={disabled} onValueChange={(paper) => { if (paper === "a4" || paper === "letter") onChange((current) => ({ ...current, paper })); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="a4">A4</SelectItem><SelectItem value="letter">Letter</SelectItem></SelectContent>
          </Select>
        </Label>
        <Label className="space-y-1">{tr("text-template-pdf-orientation")}
          <Select value={layout.orientation} disabled={disabled} onValueChange={(orientation) => { if (orientation === "portrait" || orientation === "landscape") onChange((current) => ({ ...current, orientation })); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="portrait">{tr("text-template-pdf-portrait")}</SelectItem><SelectItem value="landscape">{tr("text-template-pdf-landscape")}</SelectItem></SelectContent>
          </Select>
        </Label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{tr("text-template-pdf-margins")}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([["top", tr("text-template-pdf-top")], ["right", tr("text-template-pdf-right")], ["bottom", tr("text-template-pdf-bottom")], ["left", tr("text-template-pdf-left")]] as const).map(([side, label]) => (
            <Label key={side} className="space-y-1">{label}
              <Input type="number" min={0} max={60} step={1} value={layout[`margin_${side}_mm`]} disabled={disabled} onChange={(event) => onChange((current) => ({ ...current, [`margin_${side}_mm`]: Number(event.target.value) }))} />
            </Label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange(() => ({ ...DEFAULT_TEXT_PDF_LAYOUT }))}>{tr("text-template-pdf-reset")}</Button>
        {url && <PdfFullscreenButton source={{ url }} />}
      </div>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {pages > 1 && <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(pages) })}</FeedbackAlert>}
      {url && <object data={url} type="application/pdf" className="h-[clamp(24rem,55vh,46rem)] w-full max-sm:h-[70dvh]"><p>{tr("print-invoice-preview-unavailable")}</p></object>}
    </div>
  );
}
