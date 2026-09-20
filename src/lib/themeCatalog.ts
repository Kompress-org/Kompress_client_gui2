import { translate as tr } from "@/i18n";

export type ThemeMeta = {
  id: string;
  label: string;
  group: "light" | "dark";
  blurb: string;
};

type ThemeDefinition = Omit<ThemeMeta, "label" | "blurb"> & {
  labelKey: string;
  blurbKey: string;
};

// Featured set inspired by T3-style “pick a vibe, not a list of 100”.
// These are the ones helix users actually pick; everything else stays searchable under “All themes”.
const CURATED_THEME_DEFINITIONS: readonly ThemeDefinition[] = [
  { id: "ayu_dark", labelKey: "dynamic-ayu-dark", group: "dark", blurbKey: "ui-default-cool-blue-dark" },
  { id: "ayu_light", labelKey: "dynamic-ayu-light", group: "light", blurbKey: "ui-clean-light" },
  { id: "catppuccin_mocha", labelKey: "dynamic-catppuccin-mocha", group: "dark", blurbKey: "ui-warm-dark-pastel-accents" },
  { id: "catppuccin_latte", labelKey: "dynamic-catppuccin-latte", group: "light", blurbKey: "ui-warm-light-same-palette" },
  { id: "tokyonight_night", labelKey: "dynamic-tokyo-night", group: "dark", blurbKey: "ui-neon-blues-on-deep-navy" },
  { id: "gruvbox_dark", labelKey: "dynamic-gruvbox-dark", group: "dark", blurbKey: "ui-warm-amber-on-brown" },
  { id: "gruvbox_light", labelKey: "dynamic-gruvbox-light", group: "light", blurbKey: "ui-warm-light-same-amber" },
  { id: "nord", labelKey: "dynamic-nord", group: "dark", blurbKey: "ui-muted-arctic-blues" },
];

export function getCuratedThemes(): ThemeMeta[] {
  return CURATED_THEME_DEFINITIONS.map(({ labelKey, blurbKey, ...theme }) => ({
    ...theme,
    label: tr(labelKey),
    blurb: tr(blurbKey),
  }));
}

export function themeLabel(id: string): string {
  const hit = CURATED_THEME_DEFINITIONS.find((theme) => theme.id === id);
  if (hit) return tr(hit.labelKey);
  // pretty fallback: foo_bar → Foo Bar
  return id.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function themeGroup(id: string): "light" | "dark" {
  const hit = CURATED_THEME_DEFINITIONS.find((theme) => theme.id === id);
  if (hit) return hit.group;
  const n = id.toLowerCase();
  if (n.includes("light") || n.includes("latte") || n.includes("day") || n.includes("operandi")) return "light";
  return "dark";
}
