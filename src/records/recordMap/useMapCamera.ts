import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cameraAtLevel, inOverview, layerSize, layerTransform, needsRender, type graphLayouts } from "./camera";
import type { MapCamera } from "./canvasTypes";
import { moveCamera, type Point } from "./layout";

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const origin = { x: 0, y: 0 };

/** React owns one bounded, sharp rendering. Between renders, only the transform
 * on its common SVG + HTML parent changes. Keep the latest input separately so
 * a graph update, keyboard command or focus event cannot undo an in-flight pan. */
export function useMapCamera(initial: MapCamera | null, onChange: (camera: MapCamera) => void, layouts: ReturnType<typeof graphLayouts>) {
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, density: 1 });
  const bounds = layerSize(size, size.density);
  const [camera, setCamera] = useState(initial);
  const current = useRef(initial);
  const base = useRef({ camera, size, bounds, layouts });
  const frame = useRef(0);
  const settle = useRef<number | undefined>(undefined);
  const pointer = useRef(origin);

  const paint = useCallback(() => {
    const rendered = base.current.camera, live = current.current;
    if (!layer.current || !rendered || !live) return;
    const { x, y, scale } = layerTransform(rendered, live);
    layer.current.style.transform = x || y || scale !== 1 ? `translate(${x}px, ${y}px) scale(${scale})` : "";
  }, []);

  useLayoutEffect(() => {
    base.current = { camera, size, bounds, layouts };
    // Reset in the same commit that positions the new tables and paths.
    // If input has advanced in the meantime, apply just the remaining delta.
    paint();
  });

  const move = useCallback((next: MapCamera) => {
    current.current = next;
    setCamera(next);
    onChange(next);
  }, [onChange]);

  const draw = useCallback((finished: boolean) => {
    const { camera: rendered, size, bounds, layouts } = base.current;
    const live = current.current;
    if (!rendered || !live) return;
    const next = cameraAtLevel(rendered, live, pointer.current, size, layouts);
    if (!finished && next === live && !needsRender(rendered, live, size, bounds)) {
      paint();
      return;
    }
    current.current = next;
    // At coverage and detail boundaries, replace the layer before this frame
    // paints. A deferred render could show an empty strip or stale hit targets.
    if (rendered !== next) flushSync(() => setCamera(next));
  }, [paint]);

  const gesture = useCallback((next: MapCamera, at: Point) => {
    if (!current.current || !stage.current) return;
    current.current = { ...next, overview: inOverview(current.current) };
    pointer.current = at;
    if (settle.current === undefined) stage.current.dataset.moving = "true";
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        draw(false);
      });
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      settle.current = undefined;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      draw(true);
      if (stage.current) delete stage.current.dataset.moving;
      if (current.current) onChange(current.current);
    }, 140);
  }, [draw, onChange]);

  useLayoutEffect(() => {
    const element = stage.current!;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height, density: window.devicePixelRatio || 1 });
    });
    observer.observe(element);
    function densityChanged() {
      const density = window.devicePixelRatio || 1;
      setSize(prev => density === prev.density ? prev : { ...prev, density });
    }
    window.addEventListener("resize", densityChanged);
    const pointers = new Map<number, Point>();
    let dragged = false, start: Point | null = null;
    let rect: DOMRect | null = null, ratio = 1;
    // The global cursor magnifier can scale the entire document. Sample once
    // per gesture, outside the drawing loop.
    function measure() {
      rect = element.getBoundingClientRect();
      ratio = rect.width > 0 ? element.clientWidth / rect.width : 1;
    }
    function position(event: MouseEvent) {
      if (!rect) measure();
      return {
        x: (event.clientX - rect!.left - rect!.width / 2) * ratio,
        y: (event.clientY - rect!.top - rect!.height / 2) * ratio,
      };
    }
    function wheel(event: WheelEvent) {
      if (!current.current || !event.deltaY) return;
      event.preventDefault();
      if (settle.current === undefined) measure();
      const p = position(event);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 200 : 1);
      const factor = Math.exp(-Math.max(-180, Math.min(180, delta)) * (event.ctrlKey ? 0.009 : 0.002));
      gesture(moveCamera(current.current, factor, p), p);
    }
    function press(event: PointerEvent) {
      if (event.button !== 0 || pointers.size >= 2) return;
      if (!pointers.size) {
        measure();
        dragged = false;
        start = position(event);
      } else {
        dragged = true;
      }
      pointers.set(event.pointerId, position(event));
    }
    function drag(event: PointerEvent) {
      const old = pointers.get(event.pointerId), prior = current.current;
      if (!old || !prior) return;
      const next = position(event);
      if (!dragged && start && distance(next, start) < 4) return;
      dragged = true;
      if (!element.hasPointerCapture(event.pointerId)) element.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, next);
      if (pointers.size === 1) {
        gesture(moveCamera(prior, 1, old, next), next);
      } else {
        const [one, two] = pointers.values();
        const fixed = one === next ? two : one;
        const factor = Math.max(1, distance(next, fixed)) / Math.max(1, distance(old, fixed));
        const at = midpoint(next, fixed);
        gesture(moveCamera(prior, factor, midpoint(old, fixed), at), at);
      }
    }
    function release(event: PointerEvent) {
      pointers.delete(event.pointerId);
    }
    function suppressClick(event: MouseEvent) {
      if (!dragged || !event.detail) return;
      event.preventDefault();
      event.stopPropagation();
    }

    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("pointerdown", press);
    element.addEventListener("pointermove", drag);
    element.addEventListener("click", suppressClick, true);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", densityChanged);
      delete element.dataset.moving;
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointermove", drag);
      element.removeEventListener("click", suppressClick, true);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      if (settle.current !== undefined && current.current) {
        // A switch can unmount us between the wheel event and its animation frame.
        const { camera, size, layouts } = base.current;
        onChange(camera ? cameraAtLevel(camera, current.current, pointer.current, size, layouts) : current.current);
      }
      window.clearTimeout(settle.current);
      settle.current = undefined;
    };
  }, [gesture, onChange]);

  function keyboard(key: string) {
    if (!current.current) return false;
    const offsets: Record<string, Point> = {
      ArrowLeft: { x: 72, y: 0 }, ArrowRight: { x: -72, y: 0 },
      ArrowUp: { x: 0, y: 72 }, ArrowDown: { x: 0, y: -72 },
    };
    if (key === "+" || key === "=" || key === "-") {
      gesture(moveCamera(current.current, key === "-" ? 0.8 : 1.25, origin), origin);
    } else if (Object.hasOwn(offsets, key)) {
      gesture(moveCamera(current.current, 1, origin, offsets[key]), origin);
    } else return false;
    return true;
  }
  return { stage, layer, size, bounds, camera, current, move, keyboard, paint };
}
