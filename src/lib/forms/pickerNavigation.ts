export type PickerDirection = -1 | 1;

export function nextPickerIndex(
  currentIndex: number | null,
  resultCount: number,
  direction: PickerDirection,
): number | null {
  if (resultCount <= 0) return null;
  if (currentIndex === null || currentIndex < 0 || currentIndex >= resultCount) {
    return direction === 1 ? 0 : resultCount - 1;
  }

  return Math.min(resultCount - 1, Math.max(0, currentIndex + direction));
}
