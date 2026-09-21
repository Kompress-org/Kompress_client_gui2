import { themePalette, paletteIsDark } from "./themeContrast.ts";

export type ThemeVars = Record<string, string>;
export type ThemeSwatches = { bg: string; fg: string; primary: string; muted: string };

export function themeSwatches(variables: ThemeVars): ThemeSwatches {
  const palette = themePalette(variables);
  return { bg: palette["--background"], fg: palette["--foreground"], primary: palette["--primary"], muted: palette["--muted"] };
}

const mappingVersion = 2;
let appliedProperties = new Set<string>();

export function applyTheme(vars: ThemeVars) {
  const root = document.documentElement;
  const palette = themePalette(vars);
  for (const key of appliedProperties) {
    if (!(key in palette)) root.style.removeProperty(key);
  }
  for (const [k, v] of Object.entries(palette)) root.style.setProperty(k, `hsl(${v})`);
  appliedProperties = new Set(Object.keys(palette));
  const dark = paletteIsDark(palette);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

export function applyResolvedTheme(theme: { name?: string; variables: ThemeVars; dark: boolean }) {
  applyTheme(theme.variables);
  if (theme.name) {
    try { localStorage.setItem("app:resolved-theme", JSON.stringify({ ...theme, mappingVersion })); } catch {}
  }
}

export function applyCachedTheme(name: string) {
  try {
    const cached = JSON.parse(localStorage.getItem("app:resolved-theme") ?? "null");
    if (cached?.mappingVersion === mappingVersion && cached.name === name && cached.variables) {
      applyResolvedTheme(cached);
      return;
    }
  } catch {}
}

let themeRequest = 0;

export type ThemeLoadResult = { status: "applied" | "superseded" } | { status: "failed"; error: unknown };

export async function loadTheme(name: string, resolve: (name: string) => Promise<{ name: string; variables: ThemeVars; dark: boolean }>): Promise<ThemeLoadResult> {
  const request = ++themeRequest;
  try {
    const resolved = await resolve(name);
    if (request !== themeRequest) return { status: "superseded" };
    if (resolved.name !== name) throw new Error(`Resolved theme "${resolved.name}" does not match "${name}"`);
    applyResolvedTheme(resolved);
    return { status: "applied" };
  } catch (error) {
    if (request !== themeRequest) return { status: "superseded" };
    console.error(`Failed to load theme "${name}"`, error);
    return { status: "failed", error };
  }
}
