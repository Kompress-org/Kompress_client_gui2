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
  { id: "modus_vivendi_deuteranopia", labelKey: "theme-modus-vivendi-deuteranopia", group: "dark", blurbKey: "theme-default-red-green-dark" },
  { id: "modus_operandi_deuteranopia", labelKey: "theme-modus-operandi-deuteranopia", group: "light", blurbKey: "theme-red-green-light" },
  { id: "modus_vivendi_tritanopia", labelKey: "theme-modus-vivendi-tritanopia", group: "dark", blurbKey: "theme-blue-yellow-dark" },
  { id: "modus_operandi_tritanopia", labelKey: "theme-modus-operandi-tritanopia", group: "light", blurbKey: "theme-blue-yellow-light" },
  { id: "acme", labelKey: "theme-acme", group: "light", blurbKey: "theme-acme-description" },
  { id: "catppuccin_frappe", labelKey: "theme-catppuccin-frappe", group: "dark", blurbKey: "theme-catppuccin-frappe-description" },
  { id: "catppuccin_mocha", labelKey: "dynamic-catppuccin-mocha", group: "dark", blurbKey: "ui-warm-dark-pastel-accents" },
  { id: "catppuccin_latte", labelKey: "dynamic-catppuccin-latte", group: "light", blurbKey: "ui-warm-light-same-palette" },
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
