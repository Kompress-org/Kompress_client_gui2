import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2 } from "lucide-react";
import { useTranslation, type Language } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { configureViewer, listenToViewer, openPreview, type PdfPrint, type ViewerWindow } from "./mozilla";

export type { PdfPrint };

type Props = {
  url: string;
  title: string;
  className: string;
  live?: boolean;
  allowOutput: boolean;
  onSave?: () => void;
  onPrintReady?: (printer: PdfPrint | null) => void;
};

export function PdfViewer(props: Props) {
  const { language, t } = useTranslation();
  const [error, setError] = useState<{ url: string; message: string }>();
  if (error?.url === props.url) return <ErrorAlert>{error.message}</ErrorAlert>;
  const key = JSON.stringify([props.live ? null : props.url, language, props.allowOutput, !!props.onSave]);
  return <Preview key={key} {...props} language={language}
    onError={message => setError(previous => previous?.url === props.url ? previous :
      { url: props.url, message: message || t("pdf-preview-unavailable") })} />;
}

function Preview({ url, title, className, allowOutput, language, onSave, onPrintReady, onError }:
  Props & { language: Language; onError: (message?: string) => void }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [viewer, setViewer] = useState<ViewerWindow>();
  const [expanded, setExpanded] = useState(false);
  const save = useEffectEvent(() => onSave?.());
  const fail = useEffectEvent(onError);
  const canSave = !!onSave;

  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    function exitOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !dialog.current?.matches(":modal")) return;
      event.preventDefault();
      event.stopPropagation();
      toggleFullscreen();
    }

    function configure(event: Event) {
      const source = (event as CustomEvent<{ source: ViewerWindow }>).detail.source;
      if (!source || source !== frame.current?.contentWindow) return;
      configureViewer(source, language, allowOutput, canSave ? save : undefined);
      const app = source.PDFViewerApplication;
      void app.initializedPromise.then(() => {
        if (signal.aborted) return;
        listenToViewer(source, exitOnEscape, signal);
        app.eventBus.on("documenterror", ({ message }) => { if (!signal.aborted) fail(message); });
        setViewer(source);
      }).catch(() => { if (!signal.aborted) fail(); });
    }

    document.addEventListener("webviewerloaded", configure, { signal });
    window.addEventListener("keydown", exitOnEscape, { capture: true, signal });
    return () => controller.abort();
  }, [language, allowOutput, canSave]);

  useLayoutEffect(() => {
    if (!viewer) return;
    const controller = new AbortController();
    const { signal } = controller;
    void openPreview(viewer, url, signal).then(printer => {
      if (allowOutput && printer && !signal.aborted) onPrintReady?.(printer);
    }).catch(() => { if (!signal.aborted) fail(); });
    return () => {
      controller.abort();
      onPrintReady?.(null);
    };
  }, [viewer, url, allowOutput, onPrintReady]);

  // Moving the iframe to a portal would reload it and lose the page, zoom and search.
  function toggleFullscreen() {
    const host = dialog.current;
    if (!host) return;
    const enter = !host.matches(":modal");
    host.close();
    if (enter) host.showModal();
    else host.show();
    setExpanded(enter);
    frame.current?.focus({ preventScroll: true });
  }

  const toolbar = viewer?.document.getElementById("toolbarViewerRight");
  const label = t(expanded ? "pdf-exit-fullscreen" : "pdf-fullscreen");
  return <dialog open ref={dialog} aria-label={title} onCancel={event => {
    event.preventDefault();
    if (expanded) toggleFullscreen();
  }} className={expanded
    ? "fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    : `relative m-0 overflow-hidden border-0 bg-background p-0 ${className}`}>
    <iframe ref={frame} title={title} src="/pdfjs/web/viewer.html?file=" className="block size-full border-0" allowFullScreen
      sandbox={allowOutput ? "allow-scripts allow-same-origin allow-modals" : "allow-scripts allow-same-origin"}
      onLoad={() => { if (!(frame.current?.contentWindow as ViewerWindow | null)?.PDFViewerApplication) onError(); }} />
    {toolbar && createPortal(
      <button id="kompressFullscreen" className="toolbarButton" type="button" aria-label={label} title={label} onClick={toggleFullscreen}>
        {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>, toolbar)}
  </dialog>;
}
