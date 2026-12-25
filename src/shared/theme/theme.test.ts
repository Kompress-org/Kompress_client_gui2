import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../test/loadSource.ts";

const { themePalette, paletteIsDark, paletteBackgroundRgb } = loadSource("shared/theme/themeContrast.ts") as typeof import("./themeContrast.ts");
const { applyCachedTheme, applyTheme, loadTheme, themeProperties } = loadSource("shared/theme/theme.ts") as typeof import("./theme.ts");

test("the sidebar keeps hover, active row, and focus colors separate", () => {
  const source = {
    "--background": "0 0% 5%", "--foreground": "0 0% 98%",
    "--sidebar-accent": "210 30% 20%", "--sidebar-primary": "215 70% 30%",
    "--sidebar-marker": "210 90% 80%", "--sidebar-ring": "195 100% 65%",
  };
  const palette = themePalette(source);
  for (const [key, value] of Object.entries(source)) assert.equal(palette[key], value);
  const sidebar = readFileSync(new URL("../ui/sidebar.tsx", import.meta.url), "utf8");
  assert.match(sidebar, /data-\[active=true\]:bg-sidebar-primary data-\[active=true\]:text-sidebar-primary-foreground/);
  assert.match(sidebar, /hover:bg-sidebar-accent hover:text-sidebar-accent-foreground/);
  const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
  assert.match(css, /\[data-slot="sidebar"\]\)\s*\{\s*--ring: var\(--sidebar-ring\)/);
  assert.match(css, /\[data-active="true"\]::before\s*\{[^}]*background: var\(--sidebar-marker\)/);
});

test("feedback renders the correct surface, foreground and marker for every tone", () => {
  const { FeedbackAlert } = loadSource("shared/layout/FeedbackAlert.tsx") as typeof import("../layout/FeedbackAlert");
  for (const tone of ["info", "success", "warning", "error"] as const) {
    const role = tone === "error" ? "destructive" : tone;
    const html = renderToStaticMarkup(createElement(FeedbackAlert, { tone, children: "Message" }));
    assert.ok(html.includes(`bg-${role}-surface`), html);
    assert.ok(html.includes(`text-${role}-surface-foreground`), html);
    assert.ok(html.includes(`--${role}-marker`), html);
    assert.ok(html.includes("text-inherit"), html);
    assert.ok(!html.includes("text-muted-foreground"), html);
  }
});

test("native window background matches the theme palette", () => {
  for (const [color, expected] of [
    ["0 0% 0%", [0, 0, 0]], ["0 0% 100%", [255, 255, 255]],
    ["120 100% 25%", [0, 128, 0]], ["222 47% 11%", [15, 23, 41]],
  ] as const) {
    assert.deepEqual(paletteBackgroundRgb({ "--background": color }), expected);
  }
});

test("document first paint restores cached colors before loading the application", () => {
  const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  assert.ok(html.indexOf(script) < html.indexOf('src="/src/bootstrap.ts"'));
  for (const dark of [true, false]) {
    const properties = new Map<string, string>();
    const paint = { background: dark ? "hsl(222 47% 11%)" : "hsl(60 100% 96%)", foreground: "hsl(0 0% 80%)", dark };
    let appliedDark = false;
    const root = { style: { setProperty: (key: string, value: string) => properties.set(key, value), colorScheme: "" },
      classList: { toggle: (_key: string, value: boolean) => { appliedDark = value; } } };
    runInNewContext(script, { document: { documentElement: root },
      localStorage: { getItem: () => JSON.stringify(paint) }, CSS: { supports: () => true } });
    assert.equal(properties.get("--background"), paint.background);
    assert.equal(properties.get("--foreground"), paint.foreground);
    assert.equal(root.style.colorScheme, dark ? "dark" : "light");
    assert.equal(appliedDark, dark);
  }
});

test("missing or unreadable theme cache keeps a nonwhite initial surface", () => {
  const html = readFileSync(new URL("../../../index.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  for (const getItem of [() => null, () => "invalid JSON", () => { throw new Error("Storage unavailable"); }]) {
    const properties = new Map<string, string>();
    const root = { style: { setProperty: (key: string, value: string) => properties.set(key, value), colorScheme: "" }, classList: { toggle() {} } };
    runInNewContext(script, { document: { documentElement: root }, localStorage: { getItem } });
    assert.equal(properties.get("--background"), "#000");
    assert.equal(root.style.colorScheme, "dark");
  }
});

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
  const properties = themeProperties(palette);
  for (const [key, value] of Object.entries(source)) assert.equal(properties[key], `hsl(${value})`);
});

test("theme samples render their own navigation, button, and status colors", () => {
  const { ThemeSample } = loadSource("shared/theme/ThemeSample.tsx") as typeof import("./ThemeSample");
  const colors = themeProperties(themePalette({
    "--background": "0 0% 6%", "--foreground": "0 0% 98%", "--primary": "210 80% 60%",
    "--sidebar-primary": "210 60% 20%", "--sidebar-marker": "210 90% 80%", "--warning-text": "45 90% 60%",
  }));
  const html = renderToStaticMarkup(createElement(ThemeSample, { colors }));
  for (const key of ["--primary", "--foreground", "--sidebar-primary", "--sidebar-marker", "--warning-text"]) {
    assert.ok(html.includes(`${key}:${colors[key]}`), key);
  }
  for (const role of ["bg-primary", "bg-primary-foreground", "bg-sidebar-primary", "bg-warning-text"]) {
    assert.ok(html.includes(role), role);
  }
});

test("missing GUI tokens reuse supplied colors without inventing defaults", () => {
  const source = { "--background": "60 100% 96%", "--foreground": "0 0% 0%" };
  for (const value of Object.values(themePalette(source))) assert.ok(Object.values(source).includes(value));
  assert.throws(() => themePalette({}), /does not provide any colors/);
  assert.throws(() => themePalette({ "--primary": "0 0% 0%" }), /background and foreground/);
  assert.equal(paletteIsDark(source), false);
  assert.equal(paletteIsDark({ "--background": "220 30% 10%", "--foreground": "0 0% 100%" }), true);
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

test("malformed colors cannot reach CSS", () => {
  for (const color of ["NaN 0% 0%", "0 101% 50%", "red", "0 0% -1%", "var(--unknown)"]) {
    assert.throws(() => themePalette({ "--background": color, "--foreground": "0 0% 0%" }), /Invalid theme color/);
  }
});

test("shared controls bind text to their own surface and selection", () => {
  const read = (name: string) => readFileSync(new URL(`../ui/${name}.tsx`, import.meta.url), "utf8");
  assert.match(read("button"), /bg-background text-foreground/);
  assert.match(read("button"), /link: "text-primary-text /);
  assert.match(read("dialog"), /bg-popover text-popover-foreground/);
  assert.match(read("sheet"), /bg-popover text-popover-foreground/);
  assert.match(read("table"), /hover:bg-cursorline hover:text-cursorline-foreground/);
  assert.match(read("table"), /data-\[state=selected\]:bg-selection data-\[state=selected\]:text-selection-foreground/);
  assert.match(read("tabs"), /bg-bufferline text-bufferline-foreground/);
  assert.match(read("tabs"), /data-\[state=active\]:bg-bufferline-active.*data-\[state=active\]:text-bufferline-active-foreground/);
  const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
  for (const role of ["primary", "success", "warning", "destructive"]) {
    assert.ok(css.includes(`--muted-foreground: var(--${role}-surface-foreground)`), `${role} surface must scope secondary text`);
  }
});

test("the record page paints helix's own pairs", () => {
  const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
  const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));
  assert.match(rule('.record-field-row[data-active="true"] .record-field-value'), /background: var\(--cursorline\);\s*color: var\(--cursorline-foreground\)/);
  assert.match(rule('.record-field-row[data-active="true"] .record-field-label'), /color: var\(--linenr-selected\)/);
  assert.match(rule(".record-canvas-caret"), /background: var\(--cursor\);\s*color: var\(--cursor-foreground\)/);
  assert.match(rule(".record-command[data-danger]:hover:not(:disabled)"), /color: var\(--destructive-foreground\)/);
});

test("theme colours are used raw: no opacity, mixes, palette colours or fills as text", () => {
  const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /color-mix\(/);
  const root = new URL("../../", import.meta.url);
  const inspect = (directory: URL) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), directory);
      if (entry.isDirectory()) inspect(url);
      else if (entry.name.endsWith(".tsx")) {
        const source = readFileSync(url, "utf8");
        assert.doesNotMatch(source, /\b(?:bg|text|border|ring|outline|fill|stroke|divide|placeholder|caret|decoration)-[a-z][a-z0-9-]*\/\d+/, url.pathname);
        assert.doesNotMatch(source, /\b(?:bg|text|border)-(?:white|black|(?:red|rose|orange|amber|yellow|lime|green|emerald|sky|blue|cyan|violet|purple|fuchsia|gray|zinc|slate|neutral)-\d+)\b/, url.pathname);
        // Fill colours are backgrounds; coloured text uses the matching -text ink.
        assert.doesNotMatch(source, /\b(?:text|border)-(?:primary|success|warning|destructive)(?![\w-])/, url.pathname);
        assert.doesNotMatch(source, /color-mix\(/, url.pathname);
      }
    }
  };
  inspect(root);
});

test("switching themes replaces every token and ignores stale asynchronous resolutions", async () => {
  const properties = new Map<string, string>();
  let dark = false;
  const root = {
    style: { setProperty: (name: string, value: string) => properties.set(name, value), removeProperty: (name: string) => properties.delete(name), colorScheme: "" },
    classList: { toggle: (_name: string, value: boolean) => { dark = value; } },
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: root } });
  try {
    const markers = {
      "--sidebar-marker": "210 90% 80%", "--selection-marker": "240 60% 75%",
      "--bufferline-marker": "300 90% 70%", "--info-marker": "195 100% 65%",
      "--statusline-warning-text": "30 100% 60%",
    };
    applyTheme({ "--background": "222 47% 11%", "--foreground": "0 0% 100%", "--syntax-keyword": "300 100% 70%", "--custom-theme-color": "10 50% 50%", ...markers });
    for (const [key, value] of Object.entries(markers)) assert.equal(properties.get(key), `hsl(${value})`);
    assert.equal(dark, true);
    applyTheme({ "--background": "0 0% 100%", "--foreground": "0 0% 0%" });
    for (const key of Object.keys(markers)) assert.equal(properties.get(key), "hsl(0 0% 0%)", key);
    const expected = themePalette({ "--background": "0 0% 100%", "--foreground": "0 0% 0%" });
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
    finishAcme({ name: "acme", variables: { "--background": "60 100% 96%", "--foreground": "0 0% 0%", "--sidebar": "180 65% 81%" }, dark: false });
    await acme;
    assert.equal(properties.get("--background"), "hsl(60 100% 96%)");
    assert.equal(properties.get("--sidebar"), "hsl(180 65% 81%)");
    const loadedAcme = new Map(properties);
    const errors: unknown[][] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { errors.push(args); };
    try {
      const error = new Error("Theme file unavailable");
      assert.deepEqual(await loadTheme("missing", async () => { throw error; }), { status: "failed", error });
      assert.deepEqual(properties, loadedAcme);
      assert.deepEqual(errors, [['Failed to load theme "missing"', error]]);
    } finally {
      console.error = originalError;
    }
    let finishFirst!: (value: { name: string; variables: Record<string, string>; dark: boolean }) => void;
    const first = loadTheme("ayu_dark", () => new Promise((resolve) => { finishFirst = resolve; }));
    await loadTheme("ayu_light", async () => ({ name: "ayu_light", variables: { "--background": "0 0% 100%", "--foreground": "0 0% 0%" }, dark: false }));
    const latest = new Map(properties);
    finishFirst({ name: "ayu_dark", variables: { "--background": "222 47% 11%", "--foreground": "0 0% 100%" }, dark: true });
    await first;
    assert.deepEqual(properties, latest);
    assert.equal(root.style.colorScheme, "light");
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
