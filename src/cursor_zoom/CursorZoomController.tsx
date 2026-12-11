import Panzoom from "@panzoom/panzoom";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  clampPoint,
  clampTranslate,
  edgePanVelocity,
  focalTranslate,
  MAX_ZOOM_SCALE,
  rescaleTranslate,
  samePoint,
  stepEdgePan,
  toPanzoomOffset,
  type Point,
} from "@/cursor_zoom/cursorZoomMath";
import { lastPointer, rememberPointer, useCursorZoom } from "@/cursor_zoom/cursorZoomStore";
import { installCursorZoomShortcuts } from "@/cursor_zoom/cursorZoomShortcuts";
import { CursorZoomHud } from "@/cursor_zoom/CursorZoomHud";

const ENTER_MS = 220;
const EXIT_MS = 180;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const PULSE_MS = 260;
const PULSE_SIZE = 44;
/** Marks the unscaled HUD so hovering it does not move the magnified view. */
export const CURSOR_ZOOM_HUD_ATTRIBUTE = "data-cursor-zoom-hud";

function viewport() {
  const root = document.documentElement;
  return { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight };
}

function clearTransform(elem: HTMLElement) {
  elem.style.transform = "";
  elem.style.transformOrigin = "";
  elem.style.transition = "";
  elem.style.willChange = "";
}

/**
 * Magnifies the whole page around the pointer by transforming `document.body`, so Radix portals,
 * dialogs and toasts are magnified with the page. The HUD is portalled into `<html>`, outside the
 * transformed layer, and stays at its normal size.
 *
 * Panzoom only writes the transform: it is created with `noBind` and `disablePan`, so it never
 * listens for pointer input and cannot take clicks, selection, grid drags or editor input.
 * While magnification is off the body carries no transform at all, so `position: fixed`
 * and stacking contexts behave exactly as without this feature.
 */
export function CursorZoomController() {
  const active = useCursorZoom((state) => state.active);

  useEffect(() => {
    const body = document.body;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let phase: "off" | "on" | "exiting" = "off";
    let disposed = false;
    let translate: Point = { x: 0, y: 0 };
    let pointer: Point | null = null;
    let pointerInside = true;
    let overHud = false;
    let settleUntil = 0;
    let exitTimer = 0;
    let edgeFrame = 0;
    let lastEdgeFrame = 0;
    /** Shift is held in follow mode: the view stops following so small targets hold still. */
    let frozen = false;
    let pulse: { element: HTMLElement; animation: Animation } | null = null;

    const panzoom = Panzoom(body, {
      noBind: true,
      disablePan: true,
      disableZoom: true,
      origin: "0 0",
      minScale: 1,
      maxScale: MAX_ZOOM_SCALE,
      animate: false,
      silent: true,
      duration: ENTER_MS,
      easing: EASING,
      overflow: "",
      cursor: "",
      touchAction: "",
      setTransform: (elem: HTMLElement | SVGElement, { x, y, scale }: { x: number; y: number; scale: number }) => {
        if (disposed) return;
        const style = (elem as HTMLElement).style;
        if (phase === "off") {
          clearTransform(elem as HTMLElement);
          return;
        }
        // No `will-change: transform`: it would keep the page rasterized at 100 % and scale the
        // bitmap, blurring exactly the small text the magnifier is meant to make readable.
        // `translate(...) scale(...)` keeps screen translation linear during CSS transitions, so the
        // point under the cursor stays pinned in place instead of swooping sideways mid-animation.
        style.transformOrigin = "0 0";
        style.transform = `translate(${x * scale}px, ${y * scale}px) scale(${scale})`;
      },
    });
    // Panzoom disables text selection and touch scrolling on the element and its parent; undo that.
    panzoom.resetStyle();

    const animated = () => !reducedMotion.matches;

    const write = (scale: number, animate: boolean, duration = ENTER_MS) => {
      const offset = toPanzoomOffset(translate, scale);
      if (animate && phase === "on") settleUntil = performance.now() + duration;
      panzoom.reset({ startScale: scale, startX: offset.x, startY: offset.y, force: true, animate, duration, easing: EASING });
    };

    const writePan = () => {
      const { scale } = useCursorZoom.getState();
      // Pointer moves right after entering retarget the remaining transition instead of restarting or cutting it short.
      const remaining = animated() ? Math.round(settleUntil - performance.now()) : 0;
      const animate = remaining > 16;
      const offset = toPanzoomOffset(translate, scale);
      panzoom.pan(offset.x, offset.y, { force: true, animate, duration: animate ? remaining : 0, easing: EASING });
    };

    const focus = () => pointer ?? lastPointer();

    const stopEdgePan = () => {
      if (edgeFrame) cancelAnimationFrame(edgeFrame);
      edgeFrame = 0;
      lastEdgeFrame = 0;
    };

    const edgeTick = (now: number) => {
      edgeFrame = 0;
      const state = useCursorZoom.getState();
      if (phase !== "on" || state.followCursor || overHud || !pointerInside || !pointer) {
        lastEdgeFrame = 0;
        return;
      }
      const elapsed = lastEdgeFrame ? Math.min(now - lastEdgeFrame, 50) : 16;
      lastEdgeFrame = now;
      const next = stepEdgePan(translate, pointer, viewport(), state.scale, elapsed);
      if (samePoint(next, translate)) {
        lastEdgeFrame = 0;
        return;
      }
      translate = next;
      writePan();
      edgeFrame = requestAnimationFrame(edgeTick);
    };

    const startEdgePan = () => {
      if (edgeFrame || !pointer) return;
      const velocity = edgePanVelocity(pointer, viewport());
      if (velocity.x !== 0 || velocity.y !== 0) edgeFrame = requestAnimationFrame(edgeTick);
    };

    const clearPulse = () => {
      if (!pulse) return;
      pulse.animation.cancel();
      pulse.element.remove();
      pulse = null;
    };

    // A brief ring on the magnified spot so the eye finds it at once. It lives in `<html>`,
    // outside the scaled body, so it is drawn at screen size right around the pointer.
    const showPulse = (point: Point) => {
      clearPulse();
      if (phase !== "on" || !animated()) return;
      const element = document.createElement("div");
      if (typeof element.animate !== "function") return;
      const center = clampPoint(point, viewport());
      element.setAttribute("aria-hidden", "true");
      Object.assign(element.style, {
        position: "fixed",
        left: `${center.x - PULSE_SIZE / 2}px`,
        top: `${center.y - PULSE_SIZE / 2}px`,
        width: `${PULSE_SIZE}px`,
        height: `${PULSE_SIZE}px`,
        borderRadius: "9999px",
        border: "2px solid var(--ring)",
        pointerEvents: "none",
        zIndex: "2147483001",
        opacity: "0",
      });
      document.documentElement.appendChild(element);
      const animation = element.animate(
        [
          { transform: "scale(0.55)", opacity: 0.75 },
          { transform: "scale(1.45)", opacity: 0 },
        ],
        { duration: PULSE_MS, easing: EASING },
      );
      pulse = { element, animation };
      animation.onfinish = () => {
        if (pulse?.animation === animation) clearPulse();
      };
    };

    // Releasing Shift glides to where the pointer now is instead of jumping there.
    const unfreeze = () => {
      if (!frozen) return;
      frozen = false;
      const state = useCursorZoom.getState();
      if (phase !== "on" || !state.followCursor || overHud || !pointer) return;
      const next = focalTranslate(pointer, viewport(), state.scale);
      if (samePoint(next, translate)) return;
      translate = next;
      settleUntil = animated() ? performance.now() + ENTER_MS : 0;
      writePan();
    };

    const finishExit = () => {
      if (phase !== "exiting") return;
      window.clearTimeout(exitTimer);
      body.removeEventListener("transitionend", onExitTransitionEnd);
      phase = "off";
      clearTransform(body);
    };

    const onExitTransitionEnd = (event: TransitionEvent) => {
      if (event.target === body && event.propertyName === "transform") finishExit();
    };

    const enter = () => {
      window.clearTimeout(exitTimer);
      body.removeEventListener("transitionend", onExitTransitionEnd);
      const wasOff = phase === "off";
      overHud = false;
      frozen = false;
      const state = useCursorZoom.getState();
      translate = focalTranslate(state.anchor ?? focus(), viewport(), state.scale);
      const animate = animated();
      if (wasOff && animate) {
        // Seed a matching transform function list and origin before transitioning, so the browser
        // interpolates straight into the cursor from (0, 0, 1) instead of decomposing `none`.
        body.style.transition = "none";
        body.style.transformOrigin = "0 0";
        body.style.transform = "translate(0px, 0px) scale(1)";
        void body.offsetWidth;
      }
      phase = "on";
      write(state.scale, animate);
    };

    const exit = () => {
      if (phase !== "on") return;
      stopEdgePan();
      clearPulse();
      overHud = false;
      frozen = false;
      settleUntil = 0;
      translate = { x: 0, y: 0 };
      const animate = animated();
      if (!animate) {
        phase = "off";
        panzoom.reset({ startScale: 1, startX: 0, startY: 0, force: true, animate: false });
        clearTransform(body);
        return;
      }
      phase = "exiting";
      body.addEventListener("transitionend", onExitTransitionEnd);
      write(1, true, EXIT_MS);
      // Once the exit transition has finished the body loses every trace of the transform.
      exitTimer = window.setTimeout(finishExit, EXIT_MS + 60);
    };

    const onPointerMove = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      overHud = !!target?.closest(`[${CURSOR_ZOOM_HUD_ATTRIBUTE}]`);
      // Over the HUD the view holds still, so reaching for its buttons does not swing the page away.
      if (overHud) return;
      pointerInside = true;
      pointer = { x: event.clientX, y: event.clientY };
      rememberPointer(pointer);
      if (phase !== "on") return;
      const state = useCursorZoom.getState();
      if (state.followCursor) {
        if (frozen) {
          // Shift was released outside the window, so its keyup never arrived.
          if (!event.shiftKey) unfreeze();
          return;
        }
        const next = focalTranslate(pointer, viewport(), state.scale);
        if (samePoint(next, translate)) return;
        translate = next;
        writePan();
      } else {
        startEdgePan();
      }
    };

    const onPointerLeave = () => {
      pointerInside = false;
      overHud = false;
      stopEdgePan();
    };

    const onBlur = () => {
      onPointerLeave();
      unfreeze();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Shift" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (phase === "on") frozen = true;
      } else if (frozen && (event.altKey || event.ctrlKey || event.metaKey)) {
        // A chord such as Alt+Shift+Z is a shortcut, not a request to hold the view.
        unfreeze();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Shift") unfreeze();
    };

    const onResize = () => {
      if (phase !== "on") return;
      const state = useCursorZoom.getState();
      const size = viewport();
      translate = state.followCursor && !frozen ? focalTranslate(focus(), size, state.scale) : clampTranslate(translate, size, state.scale);
      write(state.scale, false);
    };

    // `<html>` hides overflow but can still be scrolled programmatically, e.g. when focus moves
    // to an element in the magnified area. That would misalign the view, so undo it.
    const onScroll = () => {
      if (phase !== "off" && (window.scrollX !== 0 || window.scrollY !== 0)) window.scrollTo(0, 0);
    };

    const unsubscribe = useCursorZoom.subscribe((state, previous) => {
      if (state.active !== previous.active) {
        if (state.active) enter();
        else exit();
        return;
      }
      if (!state.active || phase !== "on") return;
      if (state.scale !== previous.scale) {
        // While frozen the view is not tied to the pointer, so it zooms around it like anchored mode.
        translate = state.followCursor && !frozen
          ? focalTranslate(focus(), viewport(), state.scale)
          : rescaleTranslate(focus(), translate, previous.scale, state.scale, viewport());
        write(state.scale, animated());
      } else if (state.followCursor && !previous.followCursor) {
        translate = focalTranslate(focus(), viewport(), state.scale);
        write(state.scale, animated());
      } else if (!state.followCursor && previous.followCursor) {
        startEdgePan();
      }
    });

    // Registered before the shortcuts, which stop propagation of the keys they handle.
    window.addEventListener("keydown", onKeyDown, { capture: true });
    window.addEventListener("keyup", onKeyUp, { capture: true });
    const uninstallShortcuts = installCursorZoomShortcuts(window, { onZoomIn: showPulse });
    window.addEventListener("pointermove", onPointerMove, { passive: true, capture: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    if (useCursorZoom.getState().active) enter();

    return () => {
      disposed = true;
      unsubscribe();
      uninstallShortcuts();
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      window.removeEventListener("keyup", onKeyUp, { capture: true });
      window.removeEventListener("pointermove", onPointerMove, { capture: true });
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      stopEdgePan();
      clearPulse();
      window.clearTimeout(exitTimer);
      body.removeEventListener("transitionend", onExitTransitionEnd);
      panzoom.destroy();
      panzoom.resetStyle();
      clearTransform(body);
    };
  }, []);

  return active ? createPortal(<CursorZoomHud />, document.documentElement) : null;
}
