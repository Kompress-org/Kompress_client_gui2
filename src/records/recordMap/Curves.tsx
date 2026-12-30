import { memo, useMemo } from "react";
import type { Box, Wire } from "./layout";
import { batchCurves, visibleCurves } from "./curveBatches";

export const Curves = memo(function Curves({ paths, view, tracing }: { paths: Wire[]; view: Box; tracing: boolean }) {
  const batches = useMemo(() => batchCurves(paths), [paths]);
  return <svg className="map-curves" aria-hidden="true" viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}>
    {visibleCurves(batches, view).map(({ id, active, strokes, arrows }) => (
      <g key={id} className={active ? "map-live" : tracing ? "map-faint" : undefined}>
        <path d={strokes} stroke="currentColor" fill="none" strokeWidth={active ? 1.9 : 1.2}
          vectorEffect="non-scaling-stroke" />
        <path d={arrows} fill="currentColor" />
      </g>
    ))}
  </svg>;
});
