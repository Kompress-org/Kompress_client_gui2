import { useEffect, useState } from "react";
import { documentsApi, type TextPdfLayout } from "./api";
import { translateError } from "@/i18n";

export type TextPdfFile = { bytes: Uint8Array<ArrayBuffer>; url: string; pages: number };

export function useTextPdf(text: string | undefined, layout: TextPdfLayout | null) {
  const [result, setResult] = useState<{ text: string; layout: TextPdfLayout | null; file?: TextPdfFile; error?: string }>();
  useEffect(() => {
    setResult(undefined);
    if (text === undefined) return;
    let active = true;
    let url: string | undefined;
    void documentsApi.renderTextPdf(text, layout).then(({ pdf, pages }) => {
      if (!active) return;
      const bytes = Uint8Array.from(pdf);
      url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setResult({ text, layout, file: { bytes, pages, url } });
    }).catch(cause => { if (active) setResult({ text, layout, error: translateError(cause) }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [text, layout]);
  return result && result.text === text && result.layout === layout ? result : undefined;
}
