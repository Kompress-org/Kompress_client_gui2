import { useEffect, useState } from "react";
import { documentsApi, type TextPdfLayout } from "./api";
import { isRendererBusy } from "./lib/documentOutput";
import type { DocumentSnapshot } from "./lib/documentSnapshot";
import { translateError } from "@/i18n";

export type TextPdfFile = { bytes: Uint8Array<ArrayBuffer>; url: string; pages: number };

export function useTextPdf(profile: string, document: DocumentSnapshot | null, layout: TextPdfLayout | null) {
  const [result, setResult] = useState<{ profile: string; document: DocumentSnapshot; layout: TextPdfLayout | null; file?: TextPdfFile; error?: string; retryable?: boolean }>();
  useEffect(() => {
    setResult(undefined);
    if (!document) return;
    let active = true;
    let url: string | undefined;
    void documentsApi.previewDocumentPdf(profile, document, layout).then(({ pdf: bytes, pages }) => {
      if (!active) return;
      url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setResult({ profile, document, layout, file: { bytes, pages, url } });
    }).catch(cause => {
      if (active) setResult({ profile, document, layout, error: translateError(cause), retryable: isRendererBusy(cause) });
    });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [profile, document, layout]);
  return result && result.profile === profile && result.document === document && result.layout === layout ? result : undefined;
}
