import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { createPortal } from "react-dom";
import { CirclePause } from "lucide-react";
import { useTranslation } from "@/i18n";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { guardPageInput } from "./input";
import { setupPause } from "./store";

// Register before window shortcuts, even while the app is signing in.
export function useSetupPauseGuard() {
  const overlay = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => guardPageInput(window, () => overlay.current !== null), []);
  return overlay;
}

export function SetupPauseOverlay({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const pause = useSyncExternalStore(setupPause.subscribe, setupPause.getSnapshot);
  const visible = pause !== null;

  useLayoutEffect(() => {
    if (!visible) return;
    // Blurring a field can discard a partial date. Only frames receive keys outside this window.
    const focused = document.activeElement;
    if (focused instanceof HTMLIFrameElement) {
      (focused.closest("dialog") ?? ref.current)?.focus({ preventScroll: true });
    }
    return () => {
      if (focused instanceof HTMLElement && focused.isConnected && document.activeElement !== focused) {
        focused.focus({ preventScroll: true });
      }
    };
  }, [visible, ref]);

  if (!pause) return null;
  const name = pause.administrator?.trim();
  // A fullscreen PDF is in the browser's top layer, above every body portal.
  const container = document.querySelector("dialog:modal") ?? document.body;
  return createPortal(
    <div ref={ref} tabIndex={-1} role="status" aria-atomic="true"
      className="pointer-events-auto fixed inset-0 z-[90] flex overflow-y-auto overscroll-contain bg-black/25 p-4 outline-none">
      <div className="m-auto w-full min-w-0 max-w-md space-y-3 rounded-lg border bg-card p-5 text-sm text-card-foreground shadow-lg sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <CirclePause aria-hidden="true" className="size-5 shrink-0" />
          {t("setup-pause-title")}
        </h2>
        <div className="space-y-1">
          <p className="break-words">{name ? t("setup-pause-by-name", { name }) : t("setup-pause-administrator")}</p>
          {pause.since && <p className="text-muted-foreground">{t("setup-pause-since", { time: formatLocalDateTime(pause.since) })}</p>}
        </div>
        <p>{t("setup-pause-resume")}</p>
      </div>
    </div>,
    container,
  );
}
