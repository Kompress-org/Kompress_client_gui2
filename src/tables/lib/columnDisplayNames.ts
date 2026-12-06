export const MAX_COLUMN_DISPLAY_NAME_BYTES = 63;

export function hasValidColumnDisplayNameBoundary(value: string): boolean {
  return value.length > 0
    && value === value.trim()
    && new TextEncoder().encode(value).length <= MAX_COLUMN_DISPLAY_NAME_BYTES;
}
