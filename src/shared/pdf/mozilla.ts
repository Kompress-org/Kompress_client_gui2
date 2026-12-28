import type { Language } from "@/i18n";

export type PdfPrint = { print(): Promise<void> };

// The generic viewer exposes these on its window before it reads its options.
export type ViewerWindow = Window & {
  PDFViewerApplicationOptions: { setAll(options: Record<string, unknown>): void };
  PDFViewerApplication: {
    initializedPromise: Promise<void>;
    initialBookmark: string | null;
    open(source: { url: string }): Promise<void>;
    eventBus: { on(event: "documenterror", listener: (error: { message: string }) => void): void };
    pdfViewer: { pagesPromise: Promise<void> | null; pageViewsReady: boolean; pagesCount: number };
    findBar?: { opened: boolean };
    secondaryToolbar?: { isOpen: boolean };
    overlayManager: { active: HTMLDialogElement | null };
    triggerPrinting(): Promise<void>;
    downloadOrSave(): Promise<void>;
    _initializeAutoPrint(): Promise<void>;
  };
};

export function configureViewer(source: ViewerWindow, language: Language, allowOutput: boolean, save?: () => void) {
  source.PDFViewerApplicationOptions.setAll({
    disablePreferences: true,
    localeProperties: { lang: language === "en" ? "en-US" : language },
    defaultZoomValue: "page-fit",
    viewOnLoad: 1, // ViewOnLoad.INITIAL
    enableScripting: false,
    annotationEditorMode: -1, // AnnotationEditorType.DISABLE
    annotationMode: 1, // AnnotationMode.ENABLE, display saved form values
    supportsDownloading: allowOutput && !!save,
    supportsPrinting: allowOutput,
  });
  const app = source.PDFViewerApplication;
  // PDF.js binds both Save buttons and the shortcut during initialization.
  app.downloadOrSave = async () => { if (allowOutput) await save?.(); };
  // PDF.js also honours a document's Print action when scripting is disabled.
  app._initializeAutoPrint = async () => {};
}

export function listenToViewer(source: ViewerWindow, exitOnEscape: (event: KeyboardEvent) => void, signal: AbortSignal) {
  const app = source.PDFViewerApplication;
  // Keep the preview and Kompress's print/save actions on the same document.
  function preventReplacement(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  source.addEventListener("drop", preventReplacement, { capture: true, signal });
  source.addEventListener("click", event => {
    if (event.target === source.document.getElementById("fileInput")) preventReplacement(event);
  }, { capture: true, signal });

  // The find bar closes on keydown without marking the event as handled.
  source.addEventListener("keydown", event => {
    if (event.key !== "Escape" || app.findBar?.opened || app.secondaryToolbar?.isOpen ||
        app.overlayManager.active || source.document.fullscreenElement) return;
    exitOnEscape(event);
  }, { capture: true, signal });
}

export async function openPreview(source: ViewerWindow, url: string, signal: AbortSignal) {
  const app = source.PDFViewerApplication;
  // During live layout changes, restore the viewer's own page and zoom bookmark.
  app.initialBookmark = source.document.querySelector<HTMLAnchorElement>("#viewBookmark")?.hash.slice(1) || null;
  await app.open({ url });
  if (signal.aborted) return;
  await app.pdfViewer.pagesPromise;
  if (signal.aborted || !app.pdfViewer.pagesCount || !app.pdfViewer.pageViewsReady) return;
  return { print: () => app.triggerPrinting() };
}
