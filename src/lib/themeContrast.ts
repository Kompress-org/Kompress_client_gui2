type Color = [number, number, number];
type Palette = Record<string, string>;

const black: Color = [0, 0, 0];
const white: Color = [1, 1, 1];

function parse(value: string): Color {
  const [h, s, l] = value.split(/\s+/).map(Number.parseFloat);
  const hue = ((h % 360) + 360) % 360 / 60;
  const chroma = (1 - Math.abs(2 * l / 100 - 1)) * s / 100;
  const x = chroma * (1 - Math.abs(hue % 2 - 1));
  const channels = hue < 1 ? [chroma, x, 0] : hue < 2 ? [x, chroma, 0]
    : hue < 3 ? [0, chroma, x] : hue < 4 ? [0, x, chroma]
    : hue < 5 ? [x, 0, chroma] : [chroma, 0, x];
  return channels.map((channel) => channel + l / 100 - chroma / 2) as Color;
}

function serialize(color: Color): string {
  const [r, g, b] = color;
  const max = Math.max(...color), min = Math.min(...color);
  const delta = max - min, lightness = (max + min) / 2;
  const hue = delta === 0 ? 0 : max === r ? ((g - b) / delta + 6) % 6
    : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return `${(hue * 60).toFixed(4)} ${(saturation * 100).toFixed(4)}% ${(lightness * 100).toFixed(4)}%`;
}

function luminance(color: Color): number {
  const linear = color.map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function ratio(a: Color, b: Color): number {
  const first = luminance(a), second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function contrastRatio(first: string, second: string): number {
  return ratio(parse(first), parse(second));
}

function mix(a: Color, b: Color, amount: number): Color {
  return a.map((value, i) => value + (b[i] - value) * amount) as Color;
}

function readable(color: Color, backgrounds: Color[], target: number): Color {
  const minimum = (candidate: Color) => Math.min(...backgrounds.map((bg) => ratio(candidate, bg)));
  if (minimum(color) >= target) return color;
  const end = minimum(black) > minimum(white) ? black : white;
  for (let step = 1; step <= 1000; step++) {
    const candidate = mix(color, end, step / 1000);
    if (minimum(candidate) >= target + 0.001) return candidate;
  }
  return end;
}

// Editor scopes are color suggestions; GUI surfaces must form readable pairs.
export function accessiblePalette(source: Palette): Palette {
  const colors: Record<string, Color> = {};
  const get = (key: string, fallback: Color) => source[key] ? parse(source[key]) : fallback;
  const bg = get("--background", white);
  const dark = luminance(bg) < 0.179;
  const fg = readable(get("--foreground", dark ? white : black), [bg], 7);
  colors["--background"] = bg;
  colors["--foreground"] = fg;

  // Keep all content surfaces in the same luminance range so shared text tokens work.
  for (const key of ["--card", "--popover", "--muted", "--primary-surface", "--success-surface", "--warning-surface", "--destructive-surface"]) {
    const original = key.endsWith("-surface") ? mix(bg, get(key.replace("-surface", ""), fg), 0.06) : get(key, bg);
    let surface = original;
    for (let step = 0; ratio(fg, surface) < 7 && step <= 1000; step++) {
      surface = mix(original, bg, step / 1000);
    }
    colors[key] = surface;
  }
  const surfaces = Object.values(colors).filter((color) => color !== fg);
  for (const key of ["--card-foreground", "--popover-foreground"]) colors[key] = fg;
  colors["--muted-foreground"] = readable(get("--muted-foreground", fg), surfaces, 4.5);
  colors["--secondary"] = colors["--muted"];
  colors["--secondary-foreground"] = fg;
  colors["--accent"] = colors["--muted"];
  colors["--accent-foreground"] = fg;

  const primary = readable(get("--primary", parse(dark ? "210 90% 70%" : "215 85% 40%")), surfaces, 4.5);
  colors["--primary"] = primary;
  colors["--primary-surface-foreground"] = primary;
  colors["--primary-foreground"] = readable(get("--primary-foreground", bg), [primary], 7);
  colors["--ring"] = readable(get("--ring", primary), surfaces, 3);
  colors["--border"] = readable(get("--border", fg), surfaces, 3);
  colors["--input"] = colors["--border"];

  const sidebar = get("--sidebar", bg);
  const sidebarFg = readable(get("--sidebar-foreground", fg), [sidebar], 7);
  const sidebarAccent = mix(sidebar, sidebarFg, 0.08);
  const sidebarPrimary = readable(primary, [sidebar, sidebarAccent], 3);
  colors["--sidebar"] = sidebar;
  colors["--sidebar-foreground"] = readable(sidebarFg, [sidebar, sidebarAccent], 4.5);
  colors["--sidebar-muted-foreground"] = readable(mix(sidebar, sidebarFg, 0.75), [sidebar, sidebarAccent], 4.5);
  colors["--sidebar-primary"] = sidebarPrimary;
  colors["--sidebar-primary-foreground"] = readable(fg, [sidebarPrimary], 7);
  colors["--sidebar-accent"] = sidebarAccent;
  colors["--sidebar-accent-foreground"] = colors["--sidebar-foreground"];
  colors["--sidebar-border"] = readable(get("--border", sidebarFg), [sidebar], 3);
  colors["--sidebar-ring"] = readable(sidebarFg, [sidebar, sidebarAccent], 3);

  for (const [name, fallback] of [["success", "210 80% 45%"], ["warning", "35 90% 40%"], ["destructive", "345 75% 45%"]]) {
    const key = `--${name}`;
    const color = readable(get(key, parse(fallback)), surfaces, 4.5);
    colors[key] = color;
    colors[`${key}-foreground`] = readable(bg, [color], 7);
    colors[`${key}-text`] = color;
    colors[`${key}-surface-foreground`] = readable(color, [colors[`${key}-surface`]], 4.5);
  }
  for (const name of ["keyword", "string", "number", "constant", "function", "variable", "type", "comment", "operator"]) {
    const key = `--syntax-${name}`;
    colors[key] = readable(get(key, name === "comment" ? colors["--muted-foreground"] : fg), surfaces, 4.5);
  }
  const chartSeeds = [primary, get("--warning", parse("35 90% 45%")), get("--syntax-string", parse("185 65% 40%")),
    get("--syntax-keyword", parse("285 55% 50%")), get("--destructive", parse("345 75% 45%")), fg];
  chartSeeds.forEach((color, index) => { colors[`--chart-${index + 1}`] = readable(color, surfaces, 3); });
  return Object.fromEntries(Object.entries(colors).map(([key, color]) => [key, serialize(color)]));
}

export function paletteIsDark(palette: Palette): boolean {
  return luminance(parse(palette["--background"])) < 0.179;
}
