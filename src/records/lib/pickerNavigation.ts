export type PickerDirection = -1 | 1;

/** The last option opens the full picker. Pending suggestions cannot be accepted. */
export function linkPickerIndex(
  busy: boolean,
  highlighted: number | null,
  count: number,
  keptIndex: number,
  typed: boolean,
): number | null {
  if (busy) return null;
  if (highlighted !== null) return Math.min(highlighted, count);
  if (count > 0) return Math.max(keptIndex, 0);
  return typed ? count : null;
}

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

/**
 * Touch taps on a suggestion keep focus in its input: otherwise the tap blurs it, the
 * keyboard folds away and the list can move or close before the click lands. A mouse
 * still gets the default, so text in a suggestion stays selectable on desktop.
 */
export function keepInputFocusOnTouch(event: { pointerType: string; preventDefault(): void }) {
  if (event.pointerType !== "mouse") event.preventDefault();
}
