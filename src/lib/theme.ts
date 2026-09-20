import { accessiblePalette, paletteIsDark } from "./themeContrast.ts";

export type ThemeVars = Record<string, string>;
export type ThemeSwatches = { bg: string; fg: string; primary: string; muted: string };

export function themeSwatches(variables: ThemeVars): ThemeSwatches {
  const palette = accessiblePalette(variables);
  return { bg: palette["--background"], fg: palette["--foreground"], primary: palette["--primary"], muted: palette["--muted"] };
}

export function isDarkTheme(id: string): boolean {
  return paletteIsDark(themeFor(id));
}

// Port of `gui/theme.slint:6 Palette` + `ThemeManager` projection.
// Tauri maps the same client theme file onto CSS vars so shadcn tokens follow the TUI theme.
export const paletteDefaults: ThemeVars = {
  "--background": "0 0% 100%",
  "--foreground": "222 47% 11%",
  "--card": "0 0% 100%",
  "--card-foreground": "222 47% 11%",
  "--popover": "0 0% 100%",
  "--popover-foreground": "222 47% 11%",
  "--primary": "221 83% 53%",
  "--primary-foreground": "0 0% 98%",
  "--muted": "210 40% 96%",
  "--muted-foreground": "215 16% 47%",
  "--border": "214 32% 91%",
  "--input": "214 32% 91%",
  "--ring": "221 83% 53%",
  "--sidebar": "222 47% 11%",
  "--sidebar-foreground": "210 40% 96%",
};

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
  applyTheme(themeFor(name));
}

let themeRequest = 0;

export async function loadTheme(name: string, resolve: (name: string) => Promise<{ name: string; variables: ThemeVars; dark: boolean }>) {
  const request = ++themeRequest;
  applyCachedTheme(name);
  try {
    const resolved = await resolve(name);
    if (request === themeRequest) applyResolvedTheme(resolved);
  } catch {}
}

// Map common theme names (ayu, catppuccin, gruvbox, etc.) to CSS var overrides.
// Full mapping lives in the Rust ThemeManager; this is the web fallback so the
// shell never flashes before the Tauri `get_settings` response arrives.
export function themeFor(name: string): ThemeVars {
  const n = name.toLowerCase();
  if (n.startsWith("modus_")) {
    const dark = n.includes("vivendi");
    return {
      "--background": dark ? "0 0% 0%" : "0 0% 100%",
      "--foreground": dark ? "0 0% 100%" : "0 0% 0%",
      "--muted": dark ? "0 0% 12%" : "0 0% 94%",
      "--primary": dark ? "210 100% 75%" : "220 100% 35%",
    };
  }
  // Keep helix/ayu-style names giving distinct yet readable palettes.
  // Fallback is still light; every branch also sets sidebar so shell never mismatches.
  if (n.includes("tokyo") || n.includes("night")) {
    return {
      "--background": "235 20% 12%",
      "--foreground": "220 14% 96%",
      "--card": "235 18% 14%",
      "--card-foreground": "220 14% 96%",
      "--popover": "235 18% 14%",
      "--popover-foreground": "220 14% 96%",
      "--primary": "225 92% 68%",
      "--primary-foreground": "235 20% 12%",
      "--muted": "235 14% 20%",
      "--muted-foreground": "230 10% 70%",
      "--border": "235 14% 20%",
      "--input": "235 14% 20%",
      "--ring": "225 92% 68%",
      "--sidebar": "235 22% 10%",
      "--sidebar-foreground": "220 14% 96%",
    };
  }
  if (n.includes("catppuccin") || n.includes("mocha") || n.includes("macchiato") || n.includes("frappe")) {
    const light = n.includes("latte");
    if (light) {
      return {
        "--background": "0 0% 98%",
        "--foreground": "240 10% 15%",
        "--card": "0 0% 100%",
        "--card-foreground": "240 10% 15%",
        "--popover": "0 0% 100%",
        "--popover-foreground": "240 10% 15%",
        "--primary": "266 84% 58%",
        "--primary-foreground": "0 0% 98%",
        "--muted": "240 10% 96%",
        "--muted-foreground": "240 5% 42%",
        "--border": "240 6% 90%",
        "--input": "240 6% 90%",
        "--ring": "266 84% 58%",
        "--sidebar": "240 10% 15%",
        "--sidebar-foreground": "0 0% 96%",
      };
    }
    return {
      "--background": "240 21% 12%",
      "--foreground": "240 10% 96%",
      "--card": "240 21% 14%",
      "--card-foreground": "240 10% 96%",
      "--popover": "240 21% 14%",
      "--popover-foreground": "240 10% 96%",
      "--primary": "252 80% 74%",
      "--primary-foreground": "240 21% 12%",
      "--muted": "240 15% 20%",
      "--muted-foreground": "240 6% 68%",
      "--border": "240 15% 20%",
      "--input": "240 15% 20%",
      "--ring": "252 80% 74%",
      "--sidebar": "240 22% 10%",
      "--sidebar-foreground": "240 10% 96%",
    };
  }
  if (n.includes("gruvbox")) {
    const light = n.includes("light");
    if (light) {
      return {
        "--background": "45 30% 94%",
        "--foreground": "20 10% 18%",
        "--card": "45 30% 96%",
        "--card-foreground": "20 10% 18%",
        "--popover": "45 30% 96%",
        "--popover-foreground": "20 10% 18%",
        "--primary": "14 90% 48%",
        "--primary-foreground": "0 0% 98%",
        "--muted": "45 20% 88%",
        "--muted-foreground": "25 10% 42%",
        "--border": "45 15% 82%",
        "--input": "45 15% 82%",
        "--ring": "14 90% 48%",
        "--sidebar": "20 10% 14%",
        "--sidebar-foreground": "45 30% 94%",
      };
    }
    return {
      "--background": "25 12% 14%",
      "--foreground": "50 20% 92%",
      "--card": "25 12% 16%",
      "--card-foreground": "50 20% 92%",
      "--popover": "25 12% 16%",
      "--popover-foreground": "50 20% 92%",
      "--primary": "27 96% 61%",
      "--primary-foreground": "25 12% 14%",
      "--muted": "25 10% 22%",
      "--muted-foreground": "35 10% 64%",
      "--border": "25 10% 22%",
      "--input": "25 10% 22%",
      "--ring": "27 96% 61%",
      "--sidebar": "25 14% 10%",
      "--sidebar-foreground": "50 20% 92%",
    };
  }
  if (n.includes("nord") || n.includes("everforest") || n.includes("kanagawa")) {
    return {
      "--background": "220 16% 16%",
      "--foreground": "220 14% 92%",
      "--card": "220 16% 18%",
      "--card-foreground": "220 14% 92%",
      "--popover": "220 16% 18%",
      "--popover-foreground": "220 14% 92%",
      "--primary": "199 76% 58%",
      "--primary-foreground": "220 16% 14%",
      "--muted": "220 12% 24%",
      "--muted-foreground": "215 12% 66%",
      "--border": "220 12% 24%",
      "--input": "220 12% 24%",
      "--ring": "199 76% 58%",
      "--sidebar": "220 18% 12%",
      "--sidebar-foreground": "220 14% 92%",
    };
  }
  if (n.includes("dark") || n.includes("mocha") || n.includes("ayu_dark")) {
    return {
      "--background": "222 47% 11%",
      "--foreground": "0 0% 98%",
      "--card": "222 47% 11%",
      "--card-foreground": "0 0% 98%",
      "--popover": "222 47% 11%",
      "--popover-foreground": "0 0% 98%",
      "--primary": "217 91% 60%",
      "--primary-foreground": "222 47% 11%",
      "--muted": "217 33% 17%",
      "--muted-foreground": "215 20% 65%",
      "--border": "217 33% 17%",
      "--input": "217 33% 17%",
      "--ring": "224 76% 48%",
      "--sidebar": "222 47% 8%",
      "--sidebar-foreground": "210 40% 96%",
    };
  }
  return paletteDefaults;
}
