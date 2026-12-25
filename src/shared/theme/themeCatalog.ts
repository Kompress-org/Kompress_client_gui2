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
  { id: "t3_code_dark", labelKey: "theme-t3-code-dark", group: "dark", blurbKey: "theme-t3-code-dark-description" },
  { id: "t3_code_light", labelKey: "theme-t3-code-light", group: "light", blurbKey: "theme-t3-code-light-description" },
  { id: "t3_chat_dark", labelKey: "theme-t3-chat-dark", group: "dark", blurbKey: "theme-t3-chat-dark-description" },
  { id: "t3_chat_light", labelKey: "theme-t3-chat-light", group: "light", blurbKey: "theme-t3-chat-light-description" },
  { id: "t3_grove_dark", labelKey: "theme-t3-grove-dark", group: "dark", blurbKey: "theme-t3-grove-dark-description" },
  { id: "t3_grove_light", labelKey: "theme-t3-grove-light", group: "light", blurbKey: "theme-t3-grove-light-description" },
  { id: "t3_ocean_dark", labelKey: "theme-t3-ocean-dark", group: "dark", blurbKey: "theme-t3-ocean-dark-description" },
  { id: "t3_ocean_light", labelKey: "theme-t3-ocean-light", group: "light", blurbKey: "theme-t3-ocean-light-description" },
  { id: "t3_ember_dark", labelKey: "theme-t3-ember-dark", group: "dark", blurbKey: "theme-t3-ember-dark-description" },
  { id: "t3_ember_light", labelKey: "theme-t3-ember-light", group: "light", blurbKey: "theme-t3-ember-light-description" },
  { id: "t3_iris_dark", labelKey: "theme-t3-iris-dark", group: "dark", blurbKey: "theme-t3-iris-dark-description" },
  { id: "t3_iris_light", labelKey: "theme-t3-iris-light", group: "light", blurbKey: "theme-t3-iris-light-description" },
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
