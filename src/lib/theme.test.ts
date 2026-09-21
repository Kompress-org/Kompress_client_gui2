import assert from "node:assert/strict";
import test from "node:test";
import { themePalette, paletteIsDark } from "./themeContrast.ts";
import { applyCachedTheme, applyTheme, loadTheme, themeSwatches } from "./theme.ts";

test("theme colors are preserved even for low-contrast pairs", () => {
  const source = {
    "--background": "60 100% 96%", "--foreground": "60 80% 90%",
    "--card": "180 65% 81%", "--card-foreground": "180 40% 75%",
    "--primary": "180 65% 81%", "--primary-foreground": "60 100% 96%",
    "--accent": "60 70% 78%", "--accent-foreground": "60 80% 90%",
    "--border": "60 80% 90%", "--syntax-comment": "60 80% 90%",
    "--success": "120 30% 80%", "--warning": "35 80% 65%",
    "--destructive": "0 70% 85%", "--chart-1": "280 50% 70%",
  };
  const original = { ...source };
  const palette = themePalette(source);
  for (const [key, value] of Object.entries(source)) assert.equal(palette[key], value);
  for (const value of Object.values(palette)) assert.ok(Object.values(source).includes(value));
  assert.deepEqual(source, original);
  assert.deepEqual(themeSwatches(source), { bg: source["--background"], fg: source["--foreground"], primary: source["--primary"], muted: source["--background"] });
});

test("missing GUI tokens reuse supplied colors without inventing defaults", () => {
  const source = { "--background": "60 100% 96%", "--foreground": "0 0% 0%" };
  for (const value of Object.values(themePalette(source))) assert.ok(Object.values(source).includes(value));
  assert.throws(() => themePalette({}), /does not provide any colors/);
  assert.equal(paletteIsDark(source), false);
  assert.equal(paletteIsDark({ "--background": "220 30% 10%" }), true);
});

test("paired text colors survive surface and sidebar aliases", () => {
  const source = {
    "--background": "60 100% 96%", "--foreground": "0 0% 0%",
    "--primary": "180 65% 81%", "--primary-foreground": "0 0% 0%",
    "--accent": "60 70% 78%", "--accent-foreground": "0 0% 10%",
    "--destructive": "3 55% 40%", "--destructive-foreground": "0 0% 100%",
    "--destructive-surface": "3 55% 40%", "--destructive-surface-foreground": "0 0% 100%",
  };
  const palette = themePalette(source);
  assert.equal(palette["--primary-surface-foreground"], source["--accent-foreground"]);
  assert.equal(palette["--sidebar-accent-foreground"], source["--accent-foreground"]);
  assert.equal(palette["--sidebar-primary"], source["--accent"]);
  assert.equal(palette["--sidebar-primary-foreground"], source["--accent-foreground"]);
  assert.equal(palette["--destructive-surface-foreground"], source["--destructive-foreground"]);
  assert.equal(palette["--success-foreground"], source["--primary-foreground"]);
});

test("navigation keeps backend selection pairs and never substitutes the button fill", () => {
  for (const [background, foreground, selection, selectedText] of [
    ["180 65% 81%", "0 0% 0%", "60 70% 78%", "0 0% 0%"],
    ["220 30% 10%", "210 20% 90%", "280 50% 30%", "60 70% 90%"],
  ]) {
    const source = {
      "--background": background, "--foreground": foreground,
      "--primary": background, "--primary-foreground": foreground,
      "--sidebar": background, "--sidebar-foreground": foreground,
      "--sidebar-primary": selection, "--sidebar-primary-foreground": selectedText,
      "--sidebar-accent": selection, "--sidebar-accent-foreground": selectedText,
    };
    const palette = themePalette(source);
    assert.equal(palette["--sidebar-primary"], selection);
    assert.equal(palette["--sidebar-primary-foreground"], selectedText);
    assert.notEqual(palette["--sidebar-primary"], palette["--sidebar"]);
    for (const value of Object.values(palette)) assert.ok(Object.values(source).includes(value));
  }
});

test("partial terminal palettes resolve text separately from the background", () => {
  const source = {
    "--card": "0 0% 0%", "--popover": "0 0% 80%",
    "--popover-foreground": "0 0% 40%", "--sidebar": "0 0% 0%",
    "--sidebar-foreground": "0 0% 100%", "--muted-foreground": "0 0% 40%",
  };
  const palette = themePalette(source);
  assert.equal(palette["--background"], source["--card"]);
  assert.equal(palette["--foreground"], source["--sidebar-foreground"]);
  assert.equal(palette["--card-foreground"], source["--sidebar-foreground"]);
  assert.notEqual(palette["--background"], palette["--foreground"]);
  for (const value of Object.values(palette)) assert.ok(Object.values(source).includes(value));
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
    applyTheme({ "--background": "222 47% 11%", "--syntax-keyword": "300 100% 70%" });
    assert.equal(dark, true);
    applyTheme({ "--background": "0 0% 100%" });
    const expected = themePalette({ "--background": "0 0% 100%" });
    assert.equal(properties.size, Object.keys(expected).length);
    for (const [name, value] of Object.entries(expected)) assert.equal(properties.get(name), `hsl(${value})`);
    assert.equal(dark, false);
    assert.equal(root.style.colorScheme, "light");
    applyCachedTheme("acme");
    assert.deepEqual(properties, new Map(Object.entries(expected).map(([name, value]) => [name, `hsl(${value})`])));
    let finishAcme!: (value: { name: string; variables: Record<string, string>; dark: boolean }) => void;
    const beforeAcme = new Map(properties);
    const acme = loadTheme("acme", () => new Promise((resolve) => { finishAcme = resolve; }));
    assert.deepEqual(properties, beforeAcme);
    finishAcme({ name: "acme", variables: { "--background": "60 100% 96%", "--sidebar": "180 65% 81%" }, dark: false });
    await acme;
    assert.equal(properties.get("--background"), "hsl(60 100% 96%)");
    assert.equal(properties.get("--sidebar"), "hsl(180 65% 81%)");
    const loadedAcme = new Map(properties);
    const errors: unknown[][] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { errors.push(args); };
    try {
      const error = new Error("Theme file unavailable");
      await loadTheme("missing", async () => { throw error; });
      assert.deepEqual(properties, loadedAcme);
      assert.deepEqual(errors, [['Failed to load theme "missing"', error]]);
    } finally {
      console.error = originalError;
    }
    let finishFirst!: (value: { name: string; variables: Record<string, string>; dark: boolean }) => void;
    const first = loadTheme("ayu_dark", () => new Promise((resolve) => { finishFirst = resolve; }));
    await loadTheme("ayu_light", async () => ({ name: "ayu_light", variables: { "--background": "0 0% 100%" }, dark: false }));
    const latest = new Map(properties);
    finishFirst({ name: "ayu_dark", variables: { "--background": "222 47% 11%" }, dark: true });
    await first;
    assert.deepEqual(properties, latest);
    assert.equal(root.style.colorScheme, "light");
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
