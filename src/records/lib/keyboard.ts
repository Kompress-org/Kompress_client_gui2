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

