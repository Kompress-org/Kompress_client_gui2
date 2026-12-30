import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { MapCamera } from "./canvasTypes";
import { moveCamera, type Point, type Size } from "./layout";

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const origin = { x: 0, y: 0 };

/** Gesture samples accumulate locally. Only the latest view goes to React once per
 * frame, and the editor receives the settled camera rather than the input stream. */
export function useMapCamera(initial: MapCamera | null, onChange: (camera: MapCamera) => void) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [camera, setCamera] = useState(initial);
  const current = useRef(initial);
  const frame = useRef(0);
  const settle = useRef<number | undefined>(undefined);
  const move = useCallback((next: MapCamera, immediate = false) => {
    current.current = next;
    if (immediate) {
      setCamera(next);
    } else if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        setCamera(current.current);
      });
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      settle.current = undefined;
      if (current.current) onChange(current.current);
    }, 140);
  }, [onChange]);

  useLayoutEffect(() => {
    const element = stage.current!;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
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
      move(moveCamera(current.current, factor, p));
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
        move(moveCamera(prior, 1, old, next));
      } else {
        const [one, two] = pointers.values();
        const fixed = one === next ? two : one;
        const factor = Math.max(1, distance(next, fixed)) / Math.max(1, distance(old, fixed));
        move(moveCamera(prior, factor, midpoint(old, fixed), midpoint(next, fixed)));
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
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointermove", drag);
      element.removeEventListener("click", suppressClick, true);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      if (settle.current !== undefined && current.current) onChange(current.current);
      window.clearTimeout(settle.current);
      settle.current = undefined;
    };
  }, [move, onChange]);

  function keyboard(key: string) {
    if (!current.current) return false;
    const offsets: Record<string, Point> = {
      ArrowLeft: { x: 72, y: 0 }, ArrowRight: { x: -72, y: 0 },
      ArrowUp: { x: 0, y: 72 }, ArrowDown: { x: 0, y: -72 },
    };
    if (key === "+" || key === "=" || key === "-") {
      move(moveCamera(current.current, key === "-" ? 0.8 : 1.25, origin));
    } else if (Object.hasOwn(offsets, key)) {
      move(moveCamera(current.current, 1, origin, offsets[key]));
    } else return false;
    return true;
  }
  return { stage, size, camera, move, keyboard };
}
