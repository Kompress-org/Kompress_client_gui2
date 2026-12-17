import { useEffect, useState } from "react";
import { documentsApi, type InvoiceTemplateFormat, type TextPdfLayout } from "@/documents/api";
import { loadDocumentOutput } from "@/documents/lib/documentOutput";
import { DocumentState, type DocumentSnapshot } from "@/documents/lib/documentSnapshot";
import { translate as tr, translateError } from "@/i18n";

export type Template = { id: string; template_name: string; version: number; source_code: string; format: InvoiceTemplateFormat; pdf_layout?: TextPdfLayout };
type Preview =
  | { kind: "text"; text: string; layout?: TextPdfLayout; bytes?: Uint8Array }
  | { kind: "draft"; pages: string[] }
  | { kind: "pdf"; url: string; bytes: Uint8Array };

export function useDocumentPreview(profile: string, document: DocumentSnapshot | null) {
  const [template, setTemplate] = useState<Template>();
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview>();

  useEffect(() => {
    let cancelled = false;
    setTemplate(undefined);
    setError("");
    setPreview(undefined);
    if (!document) return;
    const urls: string[] = [];
    function objectUrl(bytes: Uint8Array<ArrayBuffer>, type: string) {
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      urls.push(url);
      return url;
    }
    void documentsApi.getDocumentTemplate(profile, document.document_id, document.template_version_id, document.version_number)
      .then(async ({ template_version: version }: { template_version?: Template }) => {
        if (cancelled) return;
        if (!version || (document.state === DocumentState.Draft && !version.source_code)) {
          throw new Error(tr("documents-template-version-missing"));
        }
        setTemplate(version);
        const output = await loadDocumentOutput(documentsApi, profile, document, version);
        if (cancelled) return;
        if (output.kind === "text") {
          setPreview({ ...output, layout: version.pdf_layout });
        } else if (output.kind === "draft") {
          setPreview({ kind: "draft", pages: output.pages.map((page) => objectUrl(Uint8Array.from(page), "image/png")) });
        } else {
          setPreview({ ...output, url: objectUrl(output.bytes, "application/pdf") });
        }
      })
      .catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [profile, document]);

  const rendering = !!document && !error && !preview;
  return { preview, rendering, error, template };
}
