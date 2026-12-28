export function pdfOptions(assets: Record<string, string>) {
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

  // Let PDF.js continue drawing after a recoverable error in a single element.
  return { BinaryDataFactory: PdfAssets };
}
