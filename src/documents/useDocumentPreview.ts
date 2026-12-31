import { useEffect, useState } from "react";
import { documentsApi, type InvoiceTemplateFormat, type TextPdfLayout } from "@/documents/api";
import { useTextPdf, type TextPdfFile } from "./useTextPdf";
import { isRendererBusy, loadDocumentOutput } from "@/documents/lib/documentOutput";
import { DocumentState, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { translate as tr, translateError } from "@/i18n";

export type Template = { id: string; template_id: string; template_name: string; version: number; source_code: string; format: InvoiceTemplateFormat; pdf_layout?: TextPdfLayout };
type Preview =
  | { kind: "text"; text: string; bytes?: Uint8Array; printable?: TextPdfFile }
  | { kind: "draft"; url: string; warnings: string[] }
  | ({ kind: "pdf" } & TextPdfFile);

export function useDocumentPreview(profile: string, document: DocumentSnapshot | null) {
  const [template, setTemplate] = useState<Template>();
  const [templatePending, setTemplatePending] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [retryable, setRetryable] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setTemplate(undefined);
    setTemplatePending(!!document);
    setError("");
    setRetryable(false);
    setPreview(undefined);
    if (!document) return;
    const urls: string[] = [];
    function objectUrl(bytes: Uint8Array<ArrayBuffer>) {
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      urls.push(url);
      return url;
    }
    const version = documentsApi.getDocumentTemplate(profile, document.document_id, document.template_version_id, document.version_number)
      .then(({ template_version }: { template_version?: Template }) => {
        if (!cancelled) setTemplate(template_version);
        return template_version;
      })
      .finally(() => { if (!cancelled) setTemplatePending(false); });
    // The historical template is optional for Sources and PDF settings. It
    // must never delay or prevent printing an already issued document.
    const draft = document.state === DocumentState.Draft;
    if (!draft) void version.catch(() => {});
    void (draft ? version : Promise.resolve(undefined))
      .then(async (source) => {
        if (cancelled) return;
        const output = await loadDocumentOutput(documentsApi, profile, document, source);
        if (cancelled) return;
        if (!output) throw new Error(tr("documents-template-version-missing"));
        if (output.kind === "text") {
          const file = output.printable;
          setPreview({ ...output, printable: file && { ...file, url: objectUrl(file.bytes) } });
        } else if (output.kind === "draft") {
          setPreview({ kind: "draft", url: objectUrl(output.pdf), warnings: output.warnings });
        } else {
          setPreview({ ...output, url: objectUrl(output.bytes) });
        }
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(translateError(cause));
        setRetryable(isRendererBusy(cause));
      });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [profile, document, attempt]);

  // Drafts and text-only issues need a printable view. A stored PDF always wins.
  const text = preview?.kind === "text" && !preview.printable && !templatePending ? document : null;
  const rendered = useTextPdf(profile, text, template?.pdf_layout ?? null);
  const pdf = preview?.kind === "pdf" ? preview : preview?.kind === "text" ? preview.printable ?? rendered?.file : undefined;
  const rendering = !!document && !error && !preview;
  const retryPreview = retryable || rendered?.retryable ? () => setAttempt(value => value + 1) : undefined;
  return { preview, pdf, pdfError: rendered?.error, rendering, error, retryPreview, template, templatePending };
}
