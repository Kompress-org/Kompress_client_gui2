/** Widths are in rem so a chosen width follows the app's font scale. `null` means the default width. */
export type SidebarWidth = number | null;

export const SIDEBAR_WIDTH_KEY = "ui:sidebarWidth";
export const SIDEBAR_MIN_WIDTH = 10;
export const SIDEBAR_MAX_WIDTH = 30;
const KEY_STEP = 1;

const DEFAULT_WIDTH_CSS = "clamp(200px, 12.5rem, 320px)";

export function sidebarWidthCss(width: SidebarWidth): string {
  return `min(${width === null ? DEFAULT_WIDTH_CSS : `${width}rem`}, 50vw)`;
}

/** The widest the sidebar may get: never more than half the window. */
export function maxSidebarWidth(viewportWidth: number, rootFontSize: number): number {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, viewportWidth / 2 / rootFontSize));
}

export function clampSidebarWidth(width: number, maximum = SIDEBAR_MAX_WIDTH): number {
  return Math.min(maximum, Math.max(SIDEBAR_MIN_WIDTH, width));
}

/** The width after a key press on the border, or `undefined` when the key does not resize. */
export function sidebarWidthForKey(key: string, width: number, maximum: number, side: "left" | "right"): SidebarWidth | undefined {
  const grow = side === "left" ? KEY_STEP : -KEY_STEP;
  switch (key) {
    case "ArrowRight": return clampSidebarWidth(width + grow, maximum);
    case "ArrowLeft": return clampSidebarWidth(width - grow, maximum);
    case "Home": return SIDEBAR_MIN_WIDTH;
    case "End": return maximum;
    case "Enter": return null;
    default: return undefined;
  }
}

export function parseSidebarWidth(raw: string | null): SidebarWidth {
  if (raw === null || raw.trim() === "") return null;
  const width = Number(raw);
  return Number.isFinite(width) ? clampSidebarWidth(width) : null;
}

export function loadSidebarWidth(): SidebarWidth {
  try {
    return parseSidebarWidth(localStorage.getItem(SIDEBAR_WIDTH_KEY));
  } catch {
    return null;
  }
}

export function saveSidebarWidth(width: SidebarWidth): void {
  try {
    if (width === null) localStorage.removeItem(SIDEBAR_WIDTH_KEY);
    else localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width));
  } catch {}
}
