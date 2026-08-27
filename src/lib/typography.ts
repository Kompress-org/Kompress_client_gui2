const DEFAULT_FONT_SIZE = 14;
const MIN_FONT_SIZE = 10;
const MAX_FONT_SIZE = 24;

export type TypographySettings = {
  fontFamily: string;
  fontSize: number;
};

export function typographyFromSettings(settings: any): TypographySettings {
  const raw = typeof settings?.raw === "string" ? settings.raw : "";
  const rawFamily = raw.match(/^\s*font_family\s*=\s*"([^"]*)"/m)?.[1];
  const rawSize = raw.match(/^\s*font_size\s*=\s*(\d+)/m)?.[1];
  return {
    fontFamily: settings?.gui?.font_family ?? settings?.font_family ?? rawFamily ?? "",
    fontSize: Number(settings?.gui?.font_size ?? settings?.font_size ?? rawSize ?? DEFAULT_FONT_SIZE),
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
