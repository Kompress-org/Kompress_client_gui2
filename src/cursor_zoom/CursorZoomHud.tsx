import type { MouseEvent, PointerEvent } from "react";
import { Minus, MousePointer2, Plus, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { MAX_ZOOM_SCALE, MIN_ZOOM_SCALE, zoomPercent } from "@/cursor_zoom/cursorZoomMath";
import { CURSOR_ZOOM_EXIT_LABEL } from "@/cursor_zoom/cursorZoomKeys";
import { useCursorZoom } from "@/cursor_zoom/cursorZoomStore";

// Clicking the HUD must not take focus away from the field the user was working in, nor bubble
// `pointerdown` to document where Radix's DismissableLayer would close an open dialog or popover.
const keepFocus = (event: MouseEvent) => event.preventDefault();
const absorbPointerDown = (event: PointerEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

/**
 * Compact controls shown while magnified. Rendered outside the transformed body (see
 * CursorZoomController), so it keeps its normal size and stays in the corner of the screen.
 * It stays faded at rest so it does not compete with toolbars underneath, and turns fully
 * opaque on hover or keyboard focus.
 */
export function CursorZoomHud() {
  const { t } = useTranslation();
  const scale = useCursorZoom((state) => state.scale);
  const followCursor = useCursorZoom((state) => state.followCursor);
  const { stepScale, setFollowCursor, deactivate } = useCursorZoom.getState();
  const exitTitle = t("cursor-zoom-exit-hint", { exit: CURSOR_ZOOM_EXIT_LABEL });

  return (
    <div
      data-cursor-zoom-hud=""
      role="toolbar"
      aria-label={t("cursor-zoom-hud-label")}
      onPointerDown={absorbPointerDown}
      className="pointer-events-auto fixed bottom-4 left-1/2 z-[2147483000] flex -translate-x-1/2 items-center gap-0.5 rounded-full border bg-popover/95 p-1 pl-3 text-sm text-popover-foreground antialiased shadow-lg backdrop-blur-sm opacity-55 transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none"
      style={{ fontFamily: "var(--app-font-family, var(--font-sans))" }}
    >
      <span role="status" aria-live="polite" className="min-w-[4.5ch] pr-1 text-center font-medium tabular-nums">
        {t("cursor-zoom-percent", { percent: zoomPercent(scale) })}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="rounded-full"
        aria-label={t("cursor-zoom-zoom-out")}
        title={t("cursor-zoom-zoom-out")}
        disabled={scale <= MIN_ZOOM_SCALE}
        onMouseDown={keepFocus}
        onClick={() => stepScale(-1)}
      >
        <Minus />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="rounded-full"
        aria-label={t("cursor-zoom-zoom-in")}
        title={t("cursor-zoom-zoom-in")}
        disabled={scale >= MAX_ZOOM_SCALE}
        onMouseDown={keepFocus}
        onClick={() => stepScale(1)}
      >
        <Plus />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="rounded-full aria-pressed:bg-accent aria-pressed:text-accent-foreground"
        aria-pressed={followCursor}
        aria-label={t("cursor-zoom-pan-follow")}
        title={t(followCursor ? "cursor-zoom-pan-follow" : "cursor-zoom-pan-anchored")}
        onMouseDown={keepFocus}
        onClick={() => setFollowCursor(!followCursor)}
      >
        <MousePointer2 />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="rounded-full"
        aria-label={exitTitle}
        title={exitTitle}
        onMouseDown={keepFocus}
        onClick={deactivate}
      >
        <X />
        <kbd className="font-mono text-xs text-muted-foreground">{CURSOR_ZOOM_EXIT_LABEL}</kbd>
      </Button>
    </div>
  );
}
