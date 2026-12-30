import { useEffect, useMemo, useRef, useState } from "react";
import type { DocumentSnapshot } from "../lib/documentSnapshot";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type TextPdfLayout } from "@/documents/api";
import { isRendererBusy } from "../lib/documentOutput";
import { PdfRetry } from "./PdfRetry";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { PdfViewer } from "@/shared/pdf/PdfViewer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { equalizeMargins, pageFit, pageSize, validLayout } from "../textEditor/pageFit";

type Props = {
  text: string;
  layout: TextPdfLayout;
  onChange: (update: (layout: TextPdfLayout) => TextPdfLayout) => void;
  disabled?: boolean;
};

/** Real document output, also available independently of the template editor. */
export function TextPdfLayoutEditor(props: Props & { profile: string; document: DocumentSnapshot }) {
  return (
    <div className="space-y-3">
      <TextPdfSettings {...props} />
      <TextPdfPreview profile={props.profile} document={props.document} text={props.text} layout={props.layout} allowOutput />
    </div>
  );
}

export function TextPdfSettings({ text, layout, onChange, disabled }: Props) {
  const { width, height } = pageSize(layout);
  const { centered } = useMemo(() => pageFit(layout, text), [layout, text]);
  const valid = validLayout(layout);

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
      {!valid && <ErrorAlert>{tr("text-workspace-layout-invalid")}</ErrorAlert>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled || !valid || layout.margin_left_mm === layout.margin_right_mm}
          onClick={() => onChange(current => equalizeMargins(current))}>{tr("text-workspace-equal")}</Button>
        <Button type="button" size="sm" variant="outline" disabled={disabled || !valid || centered === null}
          onClick={() => { if (centered !== null) onChange(current => equalizeMargins(current, centered)); }}>
          {tr("text-workspace-center")}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange(() => ({ ...DEFAULT_TEXT_PDF_LAYOUT }))}>{tr("text-template-pdf-reset")}</Button>
      </div>
      {valid && centered !== null && <p className="text-sm text-muted-foreground">{tr("text-workspace-center-note", { mm: String(centered) })}</p>}
      <p className="text-sm text-muted-foreground">{tr("text-workspace-spacing")}</p>
    </div>
  );
}

export function TextPdfPreview({ profile, document, text, layout, allowOutput, onFallback, record }: {
  profile: string;
  document?: DocumentSnapshot;
  text?: string;
  layout: TextPdfLayout;
  allowOutput: boolean;
  onFallback?: () => void;
  record?: object;
}) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ profile, document, text, layout, record, attempt }), [profile, document, text, layout, record, attempt]);
  const [result, setResult] = useState<{ request: typeof request; url?: string; pages?: number; error?: string; retryable?: boolean }>();
  const pending = useRef(Promise.resolve());
  const url = result?.url;
  const valid = validLayout(layout);
  const current = result?.request === request ? result : undefined;
  const updating = !current && !!url && !!record && result?.request.record === record;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  useEffect(() => {
    if (!valid || text === undefined) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      // Only start the newest request when the current preview request returns.
      pending.current = pending.current.then(async () => {
        if (cancelled) return;
        try {
          const rendered = document
            ? await documentsApi.previewDocumentPdf(profile, document, layout)
            : await documentsApi.renderTextPdf(profile, text, layout);
          if (cancelled) return;
          const file = new Blob([rendered.pdf], { type: "application/pdf" });
          setResult({ request, pages: rendered.pages, url: URL.createObjectURL(file) });
        } catch (cause) {
          if (!cancelled) setResult({ request, error: translateError(cause), retryable: isRendererBusy(cause) });
        }
      });
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [profile, document, text, layout, request, valid]);

  if (!valid) return <ErrorAlert>{tr("text-workspace-layout-invalid")}</ErrorAlert>;
  if (current?.error) return (
    <div className="space-y-2 p-2">
      {current.retryable ? <PdfRetry onRetry={() => setAttempt(value => value + 1)} /> : <ErrorAlert>{current.error}</ErrorAlert>}
      {onFallback && <Button type="button" size="sm" variant="outline" onClick={onFallback}>{tr("text-workspace-text")}</Button>}
    </div>
  );
  return (
    <div className="relative min-w-0" aria-busy={!current}>
      <div className="mx-auto h-[clamp(24rem,58vh,48rem)] w-full max-sm:h-[65dvh]" inert={!current}>
        {url && (result?.request.record === record) && <PdfViewer live url={url} title={tr("gui-preview")} allowOutput={allowOutput}
          className={current ? "size-full" : updating ? "size-full opacity-30" : "invisible size-full"} />}
      </div>
      {!current && <p role="status" className="absolute inset-0 grid place-items-center text-sm text-muted-foreground"><span className="rounded-md bg-background px-2 py-1">{tr(updating ? "text-workspace-updating" : "common-loading")}</span></p>}
      {current?.pages && current.pages > 1 ? <FeedbackAlert tone="warning">{tr("text-pdf-overflow", { pages: String(current.pages) })}</FeedbackAlert> : null}
    </div>
  );
}
