import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";

export function fitScale(page: { width: number; height: number }, width: number, height: number, pixelRatio: number) {
  const scale = Math.min(width / page.width, height / page.height) * pixelRatio;
  // Limit the backing bitmap on high-DPI displays without changing the displayed page size.
  return Math.min(scale, Math.sqrt(16_000_000 / (page.width * page.height)));
}

export function renderPage(pdf: PDFDocumentProxy, number: number, canvas: HTMLCanvasElement, onError: () => void) {
  let disposed = false;
  let page: PDFPageProxy;
  let drawing: RenderTask | undefined;
  const observer = new ResizeObserver(async ([{ contentRect: { width, height } }]) => {
    if (disposed || !width || !height) return;
    drawing?.cancel();
    let task: RenderTask | undefined;
    try {
      const scale = fitScale(page.getViewport({ scale: 1 }), width, height, window.devicePixelRatio);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      task = page.render({ canvas, viewport });
      drawing = task;
      await task.promise;
    } catch {
      if (!disposed && (!task || drawing === task)) onError();
    } finally {
      if (drawing === task) drawing = undefined;
    }
  });
  void pdf.getPage(number).then((loaded) => {
    if (disposed) return;
    page = loaded;
    observer.observe(canvas);
  }).catch(() => { if (!disposed) onError(); });

  return () => {
    disposed = true;
    observer.disconnect();
    drawing?.cancel();
    page?.cleanup();
  };
}
