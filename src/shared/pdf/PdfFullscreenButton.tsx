import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { useTranslation } from "@/i18n";
import { fullscreenDialogClassName } from "@/shared/layout/FullscreenView";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { renderPage } from "./renderPage";

type Source = { url: string } | { pages: readonly string[] };

export function PdfFullscreenButton({ source }: { source: Source }) {
  const { t } = useTranslation();
  if ("pages" in source ? !source.pages.length : !source.url) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="icon-sm" variant="outline" aria-label={t("pdf-fullscreen")} title={t("pdf-fullscreen")}>
          <Maximize2 />
        </Button>
      </DialogTrigger>
      <DialogContent className={fullscreenDialogClassName} showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle className="sr-only">{t("gui-preview")}</DialogTitle>
        <div className="relative min-h-0 flex-1 bg-muted">
          <FullscreenPages key={"url" in source ? source.url : source.pages[0]} source={source} />
          <DialogClose asChild>
            <Button type="button" className="absolute top-2 right-5" size="icon" variant="outline"
              aria-label={t("pdf-exit-fullscreen")} title={t("pdf-exit-fullscreen")}>
              <Minimize2 />
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PdfPage({ pdf, number, label }: {
  pdf: PDFDocumentProxy; number: number; label: string;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed || !canvas.current) return;
    return renderPage(pdf, number, canvas.current, () => setFailed(true));
  }, [pdf, number, failed]);
  if (failed) {
    return <p className="grid h-full place-items-center px-6 text-center text-sm">
      {t("pdf-page-unavailable", { page: number })}
    </p>;
  }
  return <canvas ref={canvas} role="img" aria-label={label} className="block size-full object-contain" />;
}

export function goToPage(viewport: Pick<HTMLDivElement, "focus" | "scrollTop" | "clientHeight">, index: number) {
  viewport.focus({ preventScroll: true });
  viewport.scrollTop = index * viewport.clientHeight;
}

type PdfLoad = Pick<PDFDocumentLoadingTask, "promise" | "destroy">;

export function loadPdf(url: string, publish: (pdf: PDFDocumentProxy | null) => void,
  library: Promise<{ openPdf(url: string): PdfLoad }> = import("./openPdf")) {
  let disposed = false;
  let task: PdfLoad | undefined;
  void library.then(async ({ openPdf }) => {
    if (disposed) return;
    task = openPdf(url);
    const document = await task.promise;
    if (!disposed) publish(document);
  }).catch(() => { if (!disposed) publish(null); });
  return () => {
    disposed = true;
    void task?.destroy();
  };
}

export function FullscreenPages({ source }: { source: Source }) {
  const { t } = useTranslation();
  const url = "url" in source ? source.url : undefined;
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>();
  const failed = pdf === null;
  const [current, setCurrent] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!url || failed) return;
    return loadPdf(url, setPdf);
  }, [url, failed]);

  if (failed && url) {
    return (
      <object data={`${url}#view=Fit&zoom=page-fit`} type="application/pdf" aria-label={t("gui-preview")} className="block size-full">
        <p className="p-4 text-sm">{t("print-invoice-preview-unavailable")}</p>
      </object>
    );
  }

  const count = "pages" in source ? source.pages.length : pdf?.numPages ?? 0;
  function move(delta: number) {
    if (scroll.current) goToPage(scroll.current, current + delta);
  }

  return (
    <>
      <div ref={scroll} tabIndex={0} role="region" aria-label={t("gui-preview")}
        className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onScroll={({ currentTarget }) => {
          if (!count || !currentTarget.clientHeight) return;
          const index = Math.round(currentTarget.scrollTop / currentTarget.clientHeight);
          setCurrent(Math.min(count - 1, Math.max(0, index)));
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }}>
        {!count && <LoadingStatus className="h-full justify-center" label={t("common-loading")} />}
        {Array.from({ length: count }, (_, index) => {
          if (Math.abs(current - index) > 1) return <div key={index} className="h-full snap-start" />;
          const label = t("reports-page", { page: index + 1, pages: count });
          return (
            <div key={index} className="h-full snap-start">
              {"pages" in source
                ? <img src={source.pages[index]} alt={label} className="block size-full object-contain" />
                : pdf && <PdfPage pdf={pdf} number={index + 1} label={label} />}
            </div>
          );
        })}
      </div>
      {count > 1 && (
        <div className="absolute right-5 bottom-2 flex items-center gap-1 rounded-md border bg-background text-sm tabular-nums shadow-sm">
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t("gui-prev")} disabled={current === 0} onClick={() => move(-1)}><ChevronLeft /></Button>
          <span aria-live="polite">{current + 1} / {count}</span>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t("gui-next")} disabled={current === count - 1} onClick={() => move(1)}><ChevronRight /></Button>
        </div>
      )}
    </>
  );
}
