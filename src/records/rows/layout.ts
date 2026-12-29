import type { RecordPaneDirection } from "../panes/workspace";

export type RowsPosition = "docked" | "left" | "right" | "top" | "bottom";
export type RowsBounds = { left: number; top: number; width: number; height: number };

export type RowsLayout = {
  direction?: RecordPaneDirection;
  slot: number;
  grid: boolean;
  canSplit: boolean;
};

export function rowsLayout(open: boolean, { direction, slot, grid, canSplit }: RowsLayout): {
  position: RowsPosition;
  keepSource: boolean;
} | undefined {
  if (!open || grid) return;
  // A split that no longer fits shows one tab. Opening beside must still reveal the result.
  if (!direction) return { position: "docked", keepSource: slot < 0 && canSplit };
  if (slot !== 0 && slot !== 1) return;
  const position = direction === "vertical" ? (slot === 0 ? "left" : "right") : (slot === 0 ? "top" : "bottom");
  return { position, keepSource: true };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function windowBounds(host: { width: number; height: number }, rem: number, position: RowsPosition, saved?: RowsBounds): RowsBounds {
  const width = clamp(saved?.width ?? 22 * rem, 17 * rem, host.width);
  const stacked = position === "top" || position === "bottom";
  const height = clamp(saved?.height ?? Math.min(30 * rem, host.height * (stacked ? 0.45 : 0.8)), 12 * rem, host.height);
  const right = host.width - width;
  const bottom = host.height - height;
  return {
    left: clamp(saved?.left ?? (position === "left" ? right - rem : rem), 0, right),
    top: clamp(saved?.top ?? (position === "top" ? bottom - rem : rem), 0, bottom),
    width, height,
  };
}

export function changeBounds(from: RowsBounds, action: "move" | "resize", dx: number, dy: number,
  host: { width: number; height: number }, rem: number): RowsBounds {
  if (action === "move") return {
    ...from,
    left: clamp(from.left + dx, 0, host.width - from.width),
    top: clamp(from.top + dy, 0, host.height - from.height),
  };
  return {
    ...from,
    width: clamp(from.width + dx, 17 * rem, host.width - from.left),
    height: clamp(from.height + dy, 12 * rem, host.height - from.top),
  };
}
