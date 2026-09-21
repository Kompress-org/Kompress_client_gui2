import { accessiblePalette, paletteIsDark } from "./themeContrast.ts";

export type ThemeVars = Record<string, string>;
export type ThemeSwatches = { bg: string; fg: string; primary: string; muted: string };

export function themeSwatches(variables: ThemeVars): ThemeSwatches {
  const palette = accessiblePalette(variables);
  return { bg: palette["--background"], fg: palette["--foreground"], primary: palette["--primary"], muted: palette["--muted"] };
}

export function applyTheme(vars: ThemeVars) {
  const root = document.documentElement;
  const palette = accessiblePalette(vars);
  for (const [k, v] of Object.entries(palette)) root.style.setProperty(k, `hsl(${v})`);
  const dark = paletteIsDark(palette);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

export function applyResolvedTheme(theme: { name?: string; variables: ThemeVars; dark: boolean }) {
  applyTheme(theme.variables);
  if (theme.name) {
    try { localStorage.setItem("app:resolved-theme", JSON.stringify(theme)); } catch {}
  }
}

export function applyCachedTheme(name: string) {
  try {
    const cached = JSON.parse(localStorage.getItem("app:resolved-theme") ?? "null");
    if (cached?.name === name && cached.variables) {
      applyResolvedTheme(cached);
      return;
    }
  } catch {}
}

let themeRequest = 0;

export async function loadTheme(name: string, resolve: (name: string) => Promise<{ name: string; variables: ThemeVars; dark: boolean }>) {
  const request = ++themeRequest;
  applyCachedTheme(name);
  try {
    const resolved = await resolve(name);
    if (request === themeRequest) applyResolvedTheme(resolved);
  } catch (error) {
    if (request === themeRequest) console.error(`Failed to load theme "${name}"`, error);
  }
}
