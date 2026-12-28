import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { pdfOptions } from "./pdfOptions";

GlobalWorkerOptions.workerSrc = workerUrl;

// Keep fonts, character maps and image decoders local, including in packaged builds.
const assets = import.meta.glob<string>([
  "/node_modules/pdfjs-dist/cmaps/*.bcmap",
  "/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}",
  "/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm",
], {
  exhaustive: true, eager: true, query: "?url", import: "default",
});
const options = pdfOptions(assets);

export function openPdf(url: string) {
  return getDocument({ url, ...options });
}
