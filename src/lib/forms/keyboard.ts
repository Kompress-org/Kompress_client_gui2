export type RecordKeyboardIntent = "cancel" | "save" | null;

export type RecordKeyboardEvent = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

export type RecordFieldEditability = { computed: boolean; filterLocked: boolean };

export function firstEditableField(fields: readonly RecordFieldEditability[]): number | null {
  const index = fields.findIndex((field) => !field.computed && !field.filterLocked);
  return index >= 0 ? index : null;
}

export function adjacentEditableField(
  current: number,
  fields: readonly RecordFieldEditability[],
  direction: -1 | 1,
): number | null {
  for (let index = current + direction; index >= 0 && index < fields.length; index += direction) {
    if (!fields[index].computed && !fields[index].filterLocked) return index;
  }
  return null;
}

export function recordKeyboardIntent(
  event: RecordKeyboardEvent,
  state: { editing: boolean; busy: boolean; dirty: boolean },
): RecordKeyboardIntent {
  if (!state.editing || state.busy) return null;
  if (event.key === "Escape") return "cancel";
  if (
    event.key.toLowerCase() === "s"
    && (event.ctrlKey || event.metaKey)
    && !event.altKey
    && !event.shiftKey
    && state.dirty
  ) return "save";
  return null;
}
