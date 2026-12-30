import type { MapForm } from "./entry";

/** Only these four values affect the editor while the map is closed. */
export type GridSelection = { id: string; loading?: boolean; editing?: boolean; hasDraft?: boolean };
export type GridCursor = {
  id: string;
  key: string;
  field?: string;
  readDraft?: () => MapForm;
};
export type MapRequest = { field?: string; grid?: GridCursor; returnTo: HTMLElement | null };

/** A blur (undefined) can precede a toolbar click. An explicit ID column (null) clears focus. */
export function gridMapField(previous: GridCursor | null, key: string, field: string | null | undefined) {
  return field === undefined && previous?.key === key ? previous.field : field ?? undefined;
}

/** Preserve the field captured before blur. A new unsaved row can have the same empty id. */
export function refreshGridMap(request: MapRequest | null, cursor: GridCursor | null): MapRequest | null {
  if (!request?.grid) return request;
  if (!cursor || request.grid.id !== cursor.id || request.grid.key !== cursor.key) return null;
  return request.grid.readDraft === cursor.readDraft ? request : { ...request, grid: cursor };
}
