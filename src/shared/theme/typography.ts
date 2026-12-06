import { settingsDraftFromResponse } from "@/diagnostics/settings/config";

const DEFAULT_FONT_SIZE = 14;
const MIN_FONT_SIZE = 10;
const MAX_FONT_SIZE = 24;

export type TypographySettings = {
  fontFamily: string;
  fontSize: number;
};

export function typographyFromSettings(settings: unknown): TypographySettings {
  const draft = settingsDraftFromResponse(settings, "");
  return {
    fontFamily: draft.fontFamily,
    fontSize: Number.isFinite(draft.fontSize) ? draft.fontSize : DEFAULT_FONT_SIZE,
  };
}

export function applyTypography({ fontFamily, fontSize }: TypographySettings) {
  const root = document.documentElement;
  const family = fontFamily.trim();
  const size = Number.isFinite(fontSize)
    ? Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, fontSize))
    : DEFAULT_FONT_SIZE;

  if (family) root.style.setProperty("--app-font-family", family);
  else root.style.removeProperty("--app-font-family");

  // Tailwind sizes are rem-based. Keep 14 as the current/default scale and
  // resize the complete interface proportionally when the preference changes.
  root.style.setProperty("--app-font-scale", `${(size / DEFAULT_FONT_SIZE) * 100}%`);
}
