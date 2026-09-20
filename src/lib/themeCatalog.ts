import { translate as tr } from "@/i18n";
import { themeFor } from "./theme";
import { accessiblePalette } from "./themeContrast";

export type ThemeMeta = {
  id: string;
  label: string;
  group: "light" | "dark";
  blurb: string;
  // derived preview swatches from themeFor
  swatches: { bg: string; fg: string; primary: string; muted: string };
};

type ThemeDefinition = Omit<ThemeMeta, "label" | "blurb"> & {
  labelKey: string;
  blurbKey: string;
};

function swatchesFor(id: string) {
  const v = accessiblePalette(themeFor(id));
  return {
    bg: v["--background"] ?? "0 0% 100%",
    fg: v["--foreground"] ?? "222 47% 11%",
    primary: v["--primary"] ?? "221 83% 53%",
    muted: v["--muted"] ?? "210 40% 96%",
  };
}

// Featured set inspired by T3-style “pick a vibe, not a list of 100”.
// These are the ones helix users actually pick; everything else stays searchable under “All themes”.
const CURATED_THEME_DEFINITIONS: readonly ThemeDefinition[] = [
  { id: "ayu_dark", labelKey: "dynamic-ayu-dark", group: "dark", blurbKey: "ui-default-cool-blue-dark", swatches: swatchesFor("ayu_dark") },
  { id: "ayu_light", labelKey: "dynamic-ayu-light", group: "light", blurbKey: "ui-clean-light", swatches: swatchesFor("ayu_light") },
  { id: "catppuccin_mocha", labelKey: "dynamic-catppuccin-mocha", group: "dark", blurbKey: "ui-warm-dark-pastel-accents", swatches: swatchesFor("catppuccin_mocha") },
  { id: "catppuccin_latte", labelKey: "dynamic-catppuccin-latte", group: "light", blurbKey: "ui-warm-light-same-palette", swatches: swatchesFor("catppuccin_latte") },
  { id: "tokyonight_night", labelKey: "dynamic-tokyo-night", group: "dark", blurbKey: "ui-neon-blues-on-deep-navy", swatches: swatchesFor("tokyonight_night") },
  { id: "gruvbox_dark", labelKey: "dynamic-gruvbox-dark", group: "dark", blurbKey: "ui-warm-amber-on-brown", swatches: swatchesFor("gruvbox_dark") },
  { id: "gruvbox_light", labelKey: "dynamic-gruvbox-light", group: "light", blurbKey: "ui-warm-light-same-amber", swatches: swatchesFor("gruvbox_light") },
  { id: "nord", labelKey: "dynamic-nord", group: "dark", blurbKey: "ui-muted-arctic-blues", swatches: swatchesFor("nord") },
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
