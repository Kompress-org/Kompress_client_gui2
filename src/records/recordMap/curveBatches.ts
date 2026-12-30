import { intersects, type Box, type Wire } from "./layout.ts";

type Batch = {
  id: number;
  bounds: Box;
  count: number;
  active: boolean;
  strokes: string;
  arrows: string;
};

const CELL = 512;
const MAX_CURVES = 32;

/** Build the paths once per trace, independent of how often the viewport moves.
 * Nearby bounds share a path, so one long crossing can't pull distant short paths into view. */
export function batchCurves(wires: Wire[]) {
  const normal: Batch[] = [], highlighted: Batch[] = [];
  const open = new Map<string, Batch>();
  for (const { bounds, active, path, arrow } of wires) {
    const { x, y, width, height } = bounds;
    const right = x + width, bottom = y + height;
    const key = `${+active}:${Math.floor(x / CELL)}:${Math.floor(y / CELL)}:${Math.floor(right / CELL)}:${Math.floor(bottom / CELL)}`;
    let batch = open.get(key);
    if (!batch || batch.count === MAX_CURVES) {
      batch = { id: normal.length + highlighted.length, bounds: { ...bounds }, count: 0, active, strokes: "", arrows: "" };
      open.set(key, batch);
      (active ? highlighted : normal).push(batch);
    } else {
      const box = batch.bounds;
      const left = Math.min(box.x, x), top = Math.min(box.y, y);
      box.width = Math.max(box.x + box.width, right) - left;
      box.height = Math.max(box.y + box.height, bottom) - top;
      box.x = left;
      box.y = top;
    }
    batch.count++;
    batch.strokes += path;
    batch.arrows += arrow;
  }
  // Paint highlights last, even if a dimmed wire crosses the same pixel.
  return normal.concat(highlighted);
}

export function visibleCurves(batches: Batch[], view: Box) {
  return batches.filter(batch => intersects(batch.bounds, view));
}
