import assert from "node:assert/strict";
import test from "node:test";
import { accessiblePalette, contrastRatio, paletteIsDark } from "./themeContrast.ts";
import { applyTheme, isDarkTheme, loadTheme, themeFor, themeSwatches } from "./theme.ts";

function assertPair(palette: Record<string, string>, foreground: string, background: string, minimum = 4.5) {
  const contrast = contrastRatio(palette[foreground], palette[background]);
  assert.ok(contrast >= minimum - 0.0001, `${foreground} on ${background}: ${contrast} < ${minimum}`);
}

test("state markers remain visible when normal, hover and selected surfaces coincide", () => {
  for (const lightness of [0, 25, 50, 75, 100]) {
    const surface = `0 0% ${lightness}%`;
    const palette = accessiblePalette({ "--background": surface, "--card": surface, "--popover": surface, "--muted": surface, "--primary": surface });
    for (const background of ["--background", "--card", "--popover", "--accent", "--primary-surface"]) {
      assertPair(palette, "--primary", background, 3);
      assertPair(palette, "--border", background, 3);
      assertPair(palette, "--ring", background, 3);
    }
    assertPair(palette, "--primary-foreground", "--primary");
  }
});

test("resolved preview swatches use supplied theme colors rather than name-based defaults", () => {
  const variables = { "--background": "300 10% 5%", "--foreground": "60 10% 95%", "--primary": "45 95% 80%", "--muted": "300 10% 10%" };
  const swatches = themeSwatches(variables);
  assert.equal(contrastRatio(swatches.bg, variables["--background"]), 1);
  assert.equal(contrastRatio(swatches.primary, variables["--primary"]), 1);
  assert.notDeepEqual(swatches, themeSwatches(themeFor("ayu_dark")));
  assert.ok(contrastRatio(swatches.fg, swatches.bg) >= 7);
  assert.ok(contrastRatio(swatches.primary, swatches.muted) >= 4.5);
});

test("contrast calculation matches reference black, white and middle gray pairs", () => {
  assert.equal(contrastRatio("0 0% 0%", "0 0% 100%"), 21);
  assert.equal(contrastRatio("0 0% 50%", "0 0% 50%"), 1);
  assert.ok(Math.abs(contrastRatio("0 0% 50%", "0 0% 100%") - 3.97665) < 0.00001);
});

test("sidebar repairs pale blue on gray independently of the main surface", () => {
  const palette = accessiblePalette({
    "--background": "0 0% 0%", "--foreground": "0 0% 100%",
    "--sidebar": "0 0% 31%", "--sidebar-foreground": "0 0% 80%",
    "--primary": "0 0% 60%", "--primary-foreground": "210 100% 75%",
  });
  assertPair(palette, "--sidebar-primary-foreground", "--sidebar-primary");
  assertPair(palette, "--sidebar-primary", "--sidebar", 3);
  assertPair(palette, "--sidebar-muted-foreground", "--sidebar");
  assertPair(palette, "--sidebar-foreground", "--sidebar-accent");
  assertPair(palette, "--sidebar-ring", "--sidebar-accent", 3);
});

test("fallback themes have readable text, controls, status and syntax pairs", () => {
  for (const name of ["ayu_light", "ayu_dark", "catppuccin_latte", "catppuccin_frappe", "tokyonight_night",
    "gruvbox_light", "gruvbox_dark", "nord", "modus_operandi_deuteranopia", "modus_vivendi_deuteranopia"]) {
    const palette = accessiblePalette(themeFor(name));
    for (const surface of ["--background", "--card", "--popover", "--muted", "--primary-surface", "--success-surface", "--warning-surface", "--destructive-surface"]) {
      for (const text of ["--foreground", "--muted-foreground", "--primary", "--success", "--warning", "--destructive", "--syntax-comment"]) {
        assertPair(palette, text, surface);
      }
      assertPair(palette, "--border", surface, 3);
      assertPair(palette, "--ring", surface, 3);
    }
    for (const fill of ["--primary", "--success", "--warning", "--destructive", "--sidebar-primary"]) {
      assertPair(palette, `${fill}-foreground`, fill);
    }
  }
});

test("arbitrary editor surfaces cannot leave shared GUI text unreadable", () => {
  for (let lightness = 0; lightness <= 100; lightness += 5) {
    const palette = accessiblePalette({
      "--background": `0 0% ${lightness}%`, "--foreground": `0 0% ${lightness}%`,
      "--card": "30 90% 50%", "--popover": "220 70% 30%", "--muted": "60 90% 80%",
    });
    for (const surface of ["--background", "--card", "--popover", "--muted"]) {
      assertPair(palette, "--foreground", surface);
      assertPair(palette, "--muted-foreground", surface);
      assertPair(palette, "--primary", surface);
    }
  }
});

test("readable imported hues are preserved", () => {
  const palette = accessiblePalette({
    "--background": "0 0% 0%", "--foreground": "0 0% 100%",
    "--success": "210 100% 75%", "--destructive": "60 100% 70%",
  });
  assert.equal(contrastRatio(palette["--success"], "210 100% 75%"), 1);
  assert.equal(contrastRatio(palette["--destructive"], "60 100% 70%"), 1);
});

test("mode follows background instead of incomplete theme-name heuristics", () => {
  assert.equal(isDarkTheme("catppuccin_frappe"), true);
  assert.equal(isDarkTheme("catppuccin_latte"), false);
  assert.equal(isDarkTheme("modus_vivendi_deuteranopia"), true);
  assert.equal(isDarkTheme("modus_operandi_deuteranopia"), false);
  assert.equal(paletteIsDark(accessiblePalette({ "--background": "220 30% 10%" })), true);
});

test("switching themes replaces every token and ignores stale asynchronous resolutions", async () => {
  const properties = new Map<string, string>();
  let dark = false;
  const root = {
    style: { setProperty: (name: string, value: string) => properties.set(name, value), colorScheme: "" },
    classList: { toggle: (_name: string, value: boolean) => { dark = value; } },
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: root } });
  try {
    applyTheme({ ...themeFor("ayu_dark"), "--syntax-keyword": "300 100% 70%" });
    assert.equal(dark, true);
    applyTheme({ "--background": "0 0% 100%" });
    const expected = accessiblePalette({ "--background": "0 0% 100%" });
    assert.equal(properties.size, Object.keys(expected).length);
    for (const [name, value] of Object.entries(expected)) assert.equal(properties.get(name), `hsl(${value})`);
    assert.equal(dark, false);
    assert.equal(root.style.colorScheme, "light");
    let finishFirst!: (value: { name: string; variables: Record<string, string>; dark: boolean }) => void;
    const first = loadTheme("ayu_dark", () => new Promise((resolve) => { finishFirst = resolve; }));
    await loadTheme("ayu_light", async () => ({ name: "ayu_light", variables: themeFor("ayu_light"), dark: false }));
    const latest = new Map(properties);
    finishFirst({ name: "ayu_dark", variables: themeFor("ayu_dark"), dark: true });
    await first;
    assert.deepEqual(properties, latest);
    assert.equal(root.style.colorScheme, "light");
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
