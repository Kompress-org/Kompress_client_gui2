import { useEffect, useState } from "react";
import { documentsApi, type InvoiceTemplateFormat, type TextPdfLayout } from "@/documents/api";
import { DocumentState, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { translate as tr, translateError } from "@/i18n";

export type Template = { id: string; template_name: string; version: number; source_code: string; format: InvoiceTemplateFormat; pdf_layout?: TextPdfLayout };
type Preview =
  | { kind: "text"; text: string; layout?: TextPdfLayout }
  | { kind: "draft"; pages: string[] }
  | { kind: "pdf"; url: string; bytes: Uint8Array; compiler: string };

export function useDocumentPreview(profile: string, document: DocumentSnapshot | null, data: string | null) {
  const [template, setTemplate] = useState<Template>();
  const [templateError, setTemplateError] = useState("");
  const [result, setResult] = useState<{ data: string; preview?: Preview; error?: string }>();

  useEffect(() => {
    let cancelled = false;
    setTemplate(undefined);
    setTemplateError("");
    setResult(undefined);
    if (!document) return;
    void documentsApi.getDocumentTemplate(profile, document.document_id, document.template_version_id, document.version_number)
      .then(({ template_version }) => {
        if (!template_version?.source_code) throw new Error(tr("documents-template-version-missing"));
        if (!cancelled) setTemplate(template_version);
      })
      .catch((cause) => { if (!cancelled) setTemplateError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [profile, document]);

  useEffect(() => {
    if (!document || !template || data === null) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const source = template.source_code;
        if (template.format === "text") {
          const text = await documentsApi.renderTextInvoice(source, data);
          if (!cancelled) setResult({ data, preview: { kind: "text", text, layout: template.pdf_layout } });
        } else if (document.state === DocumentState.Draft) {
          const pages = await documentsApi.previewInvoiceDraft(source, data);
          if (!cancelled) setResult({ data, preview: { kind: "draft", pages: pages.map((page) =>
            URL.createObjectURL(new Blob([Uint8Array.from(page)], { type: "image/png" }))) } });
        } else {
          const response = await documentsApi.renderInvoicePdf(source, data);
          if (cancelled) return;
          const bytes = Uint8Array.from(response.pdf);
          const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
          setResult({ data, preview: { kind: "pdf", url, bytes, compiler: response.compiler_version } });
        }
      } catch (cause) {
        if (!cancelled) setResult({ data, error: translateError(cause) });
      }
    }, data === document.data_json ? 0 : 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [document, template, data]);

  useEffect(() => () => {
    const preview = result?.preview;
    if (preview?.kind === "pdf") URL.revokeObjectURL(preview.url);
    if (preview?.kind === "draft") preview.pages.forEach((url) => URL.revokeObjectURL(url));
  }, [result]);

  const error = templateError || (data === null ? tr("documents-invalid-value") : result?.data === data ? result.error : "");
  const rendering = !!document && !error && result?.data !== data;
  return { preview: result?.preview, rendering, error, template };
}
