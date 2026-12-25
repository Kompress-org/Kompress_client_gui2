import { translate as uiMessage } from "@/i18n";
type Color = [number, number, number];
type Palette = Record<string, string>;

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

function luminance(color: Color): number {
  const linear = color.map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

export function themePalette(source: Palette): Palette {
  for (const [key, value] of Object.entries(source)) {
    const match = /^(-?\d+(?:\.\d+)?) (\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%$/.exec(value);
    if (!match || !match.slice(1).every((part) => Number.isFinite(Number(part)))
      || Number(match[2]) > 100 + 1e-9 || Number(match[3]) > 100 + 1e-9) throw new Error(uiMessage("ui-final-a29d70f489a7"));
  }
  const palette = { ...source };
  if (!Object.keys(source).length) throw new Error("Theme does not provide any colors");
  const alias = (key: string, ...candidates: string[]) => {
    const value = palette[key] ?? candidates.map((candidate) => palette[candidate]).find((value) => value !== undefined);
    if (value !== undefined) palette[key] = value;
  };
  alias("--background", "--card", "--sidebar", "--popover");
  alias("--foreground", "--card-foreground", "--sidebar-foreground", "--popover-foreground", "--muted-foreground");
  if (!palette["--background"] || !palette["--foreground"]) throw new Error("Theme must supply a GUI background and foreground");
  alias("--card", "--background");
  alias("--card-foreground", "--foreground");
  alias("--popover", "--card");
  alias("--popover-foreground", "--card-foreground");
  alias("--muted", "--background");
  alias("--muted-foreground", "--foreground");
  alias("--primary", "--foreground");
  alias("--primary-foreground", "--background");
  alias("--primary-text", "--foreground");
  alias("--secondary", "--muted");
  alias("--secondary-foreground", "--foreground");
  alias("--accent", "--muted");
  alias("--accent-foreground", "--foreground");
  alias("--primary-surface", "--accent");
  alias("--primary-surface-foreground", "--accent-foreground");
  alias("--border", "--muted-foreground");
  alias("--input", "--border");
  alias("--ring", "--primary");
  alias("--sidebar", "--background");
  alias("--sidebar-foreground", "--foreground");
  alias("--sidebar-muted-foreground", "--sidebar-foreground");
  alias("--sidebar-primary", "--accent");
  alias("--sidebar-primary-foreground", "--accent-foreground");
  alias("--sidebar-marker", "--sidebar-primary-foreground");
  alias("--sidebar-accent", "--accent");
  alias("--sidebar-accent-foreground", "--accent-foreground");
  alias("--sidebar-border", "--border");
  alias("--sidebar-ring", "--ring");
  alias("--statusline", "--sidebar");
  alias("--statusline-foreground", "--sidebar-foreground");
  for (const mode of ["normal", "insert", "select"]) {
    alias(`--statusline-${mode}`, "--primary");
    alias(`--statusline-${mode}-foreground`, "--primary-foreground");
  }
  alias("--cursorline", "--secondary");
  alias("--cursorline-foreground", "--secondary-foreground");
  alias("--linenr-selected", "--cursorline-foreground");
  alias("--selection", "--accent");
  alias("--selection-foreground", "--accent-foreground");
  alias("--selection-marker", "--selection-foreground");
  alias("--cursor", "--primary");
  alias("--cursor-foreground", "--primary-foreground");
  alias("--bufferline", "--statusline");
  alias("--bufferline-foreground", "--statusline-foreground");
  alias("--bufferline-active", "--background");
  alias("--bufferline-active-foreground", "--foreground");
  alias("--bufferline-marker", "--bufferline-active-foreground");
  for (const name of ["info", "success", "warning", "destructive"]) {
    alias(`--${name}`, "--primary");
    alias(`--${name}-foreground`, "--primary-foreground");
    alias(`--${name}-text`, "--foreground");
    alias(`--${name}-surface`, "--background");
    alias(`--${name}-surface-foreground`, "--foreground");
    alias(`--${name}-marker`, `--${name}-surface-foreground`);
    alias(`--statusline-${name}-text`, "--statusline-foreground");
  }
  for (const name of ["keyword", "string", "number", "constant", "function", "variable", "type", "comment", "operator"]) {
    alias(`--syntax-${name}`, name === "comment" ? "--muted-foreground" : "--foreground");
  }
  // Chart series use helix syntax colours: themes make them visible on the background.
  ["--syntax-keyword", "--syntax-string", "--syntax-function", "--syntax-type", "--syntax-constant", "--destructive-text"].forEach((key, index) => {
    alias(`--chart-${index + 1}`, key);
  });
  return palette;
}

export function paletteIsDark(palette: Palette): boolean {
  return luminance(parse(palette["--background"])) < 0.179;
}

export function paletteBackgroundRgb(palette: Palette): [number, number, number] {
  const [r, g, b] = parse(palette["--background"]);
  return [r, g, b].map(channel => Math.round(channel * 255)) as [number, number, number];
}
