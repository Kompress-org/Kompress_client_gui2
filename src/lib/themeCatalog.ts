import { themeFor } from "./theme";

export type ThemeMeta = {
  id: string;
  label: string;
  group: "light" | "dark";
  blurb: string;
  // derived preview swatches from themeFor
  swatches: { bg: string; fg: string; primary: string; muted: string };
};

function swatchesFor(id: string) {
  const v = themeFor(id);
  return {
    bg: v["--background"] ?? "0 0% 100%",
    fg: v["--foreground"] ?? "222 47% 11%",
    primary: v["--primary"] ?? "221 83% 53%",
    muted: v["--muted"] ?? "210 40% 96%",
  };
}

// Featured set inspired by T3-style “pick a vibe, not a list of 100”.
// These are the ones helix users actually pick; everything else stays searchable under “All themes”.
export const CURATED_THEMES: ThemeMeta[] = [
  { id: "ayu_dark", label: "Ayu Dark", group: "dark", blurb: "Default · cool blue dark", swatches: swatchesFor("ayu_dark") },
  { id: "ayu_light", label: "Ayu Light", group: "light", blurb: "Clean light", swatches: swatchesFor("ayu_light") },
  { id: "catppuccin_mocha", label: "Catppuccin Mocha", group: "dark", blurb: "Warm dark · pastel accents", swatches: swatchesFor("catppuccin_mocha") },
  { id: "catppuccin_latte", label: "Catppuccin Latte", group: "light", blurb: "Warm light · same palette", swatches: swatchesFor("catppuccin_latte") },
  { id: "tokyonight_night", label: "Tokyo Night", group: "dark", blurb: "Neon blues on deep navy", swatches: swatchesFor("tokyonight_night") },
  { id: "gruvbox_dark", label: "Gruvbox Dark", group: "dark", blurb: "Warm amber on brown", swatches: swatchesFor("gruvbox_dark") },
  { id: "gruvbox_light", label: "Gruvbox Light", group: "light", blurb: "Warm light · same amber", swatches: swatchesFor("gruvbox_light") },
  { id: "nord", label: "Nord", group: "dark", blurb: "Muted arctic blues", swatches: swatchesFor("nord") },
];

export function themeLabel(id: string): string {
  const hit = CURATED_THEMES.find((t) => t.id === id);
  if (hit) return hit.label;
  // pretty fallback: foo_bar → Foo Bar
  return id.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function themeGroup(id: string): "light" | "dark" {
  const hit = CURATED_THEMES.find((t) => t.id === id);
  if (hit) return hit.group;
  const n = id.toLowerCase();
  if (n.includes("light") || n.includes("latte") || n.includes("day")) return "light";
  return "dark";
}
