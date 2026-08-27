export type ThemeVars = Record<string, string>;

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
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

// Map common theme names (ayu, catppuccin, gruvbox, etc.) to CSS var overrides.
// Full mapping lives in the Rust ThemeManager; this is the web fallback so the
// shell never flashes before the Tauri `get_settings` response arrives.
export function themeFor(name: string): ThemeVars {
  const n = name.toLowerCase();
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
