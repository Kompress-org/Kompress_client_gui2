import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

// Keep fonts, character maps and image decoders local, including in packaged builds.
const assets = import.meta.glob<string>("/node_modules/pdfjs-dist/{cmaps,standard_fonts,wasm}/*.{bcmap,pfb,ttf,wasm}", {
  exhaustive: true, eager: true, query: "?url", import: "default",
});
const assetUrls = new Map(Object.entries(assets).map(([path, url]) => [path.split("/").pop(), url]));

class PdfAssets {
  async fetch({ filename }: { filename: string }) {
    const url = assetUrls.get(filename);
    if (!url) throw new Error(`Missing PDF resource ${filename}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load PDF resource ${filename}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

export function openPdf(url: string) {
  return getDocument({ url, BinaryDataFactory: PdfAssets, stopAtErrors: true });
}
