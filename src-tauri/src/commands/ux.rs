use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use tauri::Manager;
use ux_config::theme::{Theme, ThemeColor, ThemeInheritanceError, ThemeModifier, ThemeStyle};

#[derive(Debug, Serialize)]
pub struct ResolvedTheme {
    pub name: String,
    pub variables: BTreeMap<String, String>,
    pub dark: bool,
}

#[derive(serde::Deserialize)]
struct BundledThemes {
    scopes: toml::Table,
    palettes: BTreeMap<String, toml::Table>,
}

static T3_THEMES: LazyLock<BundledThemes> = LazyLock::new(|| {
    toml::from_str(include_str!("ux/t3/palettes.toml")).expect("valid bundled T3 themes")
});

fn bundled_theme(name: &str) -> Option<toml::Value> {
    let palette = T3_THEMES.palettes.get(name)?;
    let mut theme = T3_THEMES.scopes.clone();
    theme.insert("palette".into(), toml::Value::Table(palette.clone()));
    Some(toml::Value::Table(theme))
}

fn theme_directories(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut directories = Vec::new();
    if let Ok(path) = crate::storage::config_file() {
        if let Some(parent) = path.parent() {
            directories.push(parent.join("themes"));
        }
    }
    if let Ok(path) = crate::storage::state_dir() {
        directories.push(path.join("themes"));
    }
    if let Ok(path) = std::env::var("XDG_CONFIG_HOME") {
        directories.push(PathBuf::from(path).join("helix").join("themes"));
    } else if let Ok(path) = std::env::var("HOME") {
        directories.push(
            PathBuf::from(path)
                .join(".config")
                .join("helix")
                .join("themes"),
        );
    }
    if cfg!(debug_assertions) {
        directories
            .push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../client/runtime/themes"));
    }
    if let Ok(path) = app.path().resource_dir() {
        directories.push(path.join("themes"));
    }
    directories
}

pub fn theme_names(app: &tauri::AppHandle) -> Vec<String> {
    let mut names = BTreeSet::new();
    for directory in theme_directories(app) {
        let Ok(entries) = std::fs::read_dir(directory) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|extension| extension.to_str()) != Some("toml") {
                continue;
            }
            if let Some(name) = path.file_stem().and_then(|name| name.to_str()) {
                names.insert(name.to_string());
            }
        }
    }
    if names.is_empty() {
        names.insert("modus_vivendi_deuteranopia".into());
        names.insert("modus_operandi_deuteranopia".into());
        names.insert("acme".into());
    }
    names.extend(T3_THEMES.palettes.keys().cloned());
    names.into_iter().collect()
}

fn read_theme_value(app: &tauri::AppHandle, name: &str) -> Result<toml::Value, String> {
    if name.is_empty() || Path::new(name).components().count() != 1 {
        return Err("Theme name must not contain a path".into());
    }
    for directory in theme_directories(app) {
        let path = directory.join(format!("{name}.toml"));
        if path.is_file() {
            let source = std::fs::read_to_string(&path)
                .map_err(|error| format!("Failed to read theme '{}': {error}", path.display()))?;
            return toml::from_str(&source)
                .map_err(|error| format!("Failed to parse theme '{}': {error}", path.display()));
        }
    }
    bundled_theme(name).ok_or_else(|| format!("Theme '{name}' was not found"))
}

fn inheritance_error(error: ThemeInheritanceError<String>) -> String {
    match error {
        ThemeInheritanceError::Theme(error) => error.to_string(),
        ThemeInheritanceError::Source { name, source } => {
            format!("Failed to load inherited theme '{name}': {source}")
        }
        ThemeInheritanceError::Cycle { name } => {
            format!("Theme inheritance cycle contains '{name}'")
        }
    }
}

fn rgb(color: ThemeColor) -> Option<(u8, u8, u8)> {
    match color {
        ThemeColor::Default => None,
        ThemeColor::Black => Some((0, 0, 0)),
        ThemeColor::Red => Some((205, 49, 49)),
        ThemeColor::Green => Some((13, 188, 121)),
        ThemeColor::Yellow => Some((229, 229, 16)),
        ThemeColor::Blue => Some((36, 114, 200)),
        ThemeColor::Magenta => Some((188, 63, 188)),
        ThemeColor::Cyan => Some((17, 168, 205)),
        ThemeColor::Gray => Some((204, 204, 204)),
        ThemeColor::LightRed => Some((241, 76, 76)),
        ThemeColor::LightGreen => Some((35, 209, 139)),
        ThemeColor::LightYellow => Some((245, 245, 67)),
        ThemeColor::LightBlue => Some((59, 142, 234)),
        ThemeColor::LightMagenta => Some((214, 112, 214)),
        ThemeColor::LightCyan => Some((41, 184, 219)),
        ThemeColor::DarkGray => Some((102, 102, 102)),
        ThemeColor::White => Some((255, 255, 255)),
        ThemeColor::Rgb(red, green, blue) => Some((red, green, blue)),
        ThemeColor::Indexed(index) => indexed_rgb(index),
    }
}

fn indexed_rgb(index: u8) -> Option<(u8, u8, u8)> {
    const ANSI: [(u8, u8, u8); 16] = [
        (0, 0, 0),
        (128, 0, 0),
        (0, 128, 0),
        (128, 128, 0),
        (0, 0, 128),
        (128, 0, 128),
        (0, 128, 128),
        (192, 192, 192),
        (128, 128, 128),
        (255, 0, 0),
        (0, 255, 0),
        (255, 255, 0),
        (0, 0, 255),
        (255, 0, 255),
        (0, 255, 255),
        (255, 255, 255),
    ];
    if index < 16 {
        return Some(ANSI[index as usize]);
    }
    if index < 232 {
        const LEVELS: [u8; 6] = [0, 95, 135, 175, 215, 255];
        let value = index - 16;
        return Some((
            LEVELS[(value / 36) as usize],
            LEVELS[((value % 36) / 6) as usize],
            LEVELS[(value % 6) as usize],
        ));
    }
    let level = 8 + (index - 232) * 10;
    Some((level, level, level))
}

type Rgb = (u8, u8, u8);

/// WCAG contrast for normal text: what the GUI requires wherever a pair carries information.
const READABLE: f64 = 4.5;
/// Coloured text that marks a state (diagnostics, the active label), as helix shows it in
/// its gutter and statusline: the hue carries meaning, so it may be dimmer than plain text.
const VISIBLE: f64 = 3.0;

fn hsl(color: ThemeColor) -> Option<String> {
    rgb(color).map(hsl_text)
}

fn hsl_text((red, green, blue): Rgb) -> String {
    let red = f64::from(red) / 255.0;
    let green = f64::from(green) / 255.0;
    let blue = f64::from(blue) / 255.0;
    let maximum = red.max(green).max(blue);
    let minimum = red.min(green).min(blue);
    let lightness = (maximum + minimum) / 2.0;
    let delta = maximum - minimum;
    let saturation = if delta == 0.0 {
        0.0
    } else {
        delta / (1.0 - (2.0 * lightness - 1.0).abs())
    };
    let hue = if delta == 0.0 {
        0.0
    } else if maximum == red {
        60.0 * (((green - blue) / delta) % 6.0)
    } else if maximum == green {
        60.0 * (((blue - red) / delta) + 2.0)
    } else {
        60.0 * (((red - green) / delta) + 4.0)
    };
    let hue = if hue < 0.0 { hue + 360.0 } else { hue };
    format!("{hue} {}% {}%", saturation * 100.0, lightness * 100.0)
}

fn luminance((red, green, blue): Rgb) -> f64 {
    let channel = |value: u8| {
        let value = f64::from(value) / 255.0;
        if value <= 0.04045 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
}

fn contrast(first: Rgb, second: Rgb) -> f64 {
    let (first, second) = (luminance(first), luminance(second));
    (first.max(second) + 0.05) / (first.min(second) + 0.05)
}

/// What helix accumulates in a cell: each scope patches the colours it sets onto the
/// surface below, and `reversed` swaps them only when the cell is drawn.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Paint {
    background: Rgb,
    foreground: Rgb,
    reversed: bool,
}

impl Paint {
    fn patch(self, style: &ThemeStyle) -> Self {
        Self {
            background: style.background.and_then(rgb).unwrap_or(self.background),
            foreground: style.foreground.and_then(rgb).unwrap_or(self.foreground),
            reversed: self.reversed || style.modifiers.contains(&ThemeModifier::Reversed),
        }
    }

    fn inverted(self) -> Self {
        Self {
            reversed: !self.reversed,
            ..self
        }
    }

    fn background(self) -> Rgb {
        if self.reversed {
            self.foreground
        } else {
            self.background
        }
    }

    fn foreground(self) -> Rgb {
        if self.reversed {
            self.background
        } else {
            self.foreground
        }
    }

    fn readable(self) -> bool {
        contrast(self.background(), self.foreground()) >= READABLE
    }
}

/// The first candidate the theme defines itself, else helix's lookup of the first one
/// (the scope or its nearest dotted parent).
fn first_scope(theme: &Theme, scopes: &[&str]) -> ThemeStyle {
    scopes
        .iter()
        .find_map(|scope| theme.try_get_exact(scope).cloned())
        .unwrap_or_else(|| theme.get(scopes[0]))
}

/// The first readable candidate that stands apart from the surface it sits on.
fn choose(
    candidates: impl IntoIterator<Item = Paint>,
    around: Option<Rgb>,
    fallback: Paint,
) -> Paint {
    candidates
        .into_iter()
        .find(|paint| {
            paint.readable() && around.is_none_or(|surface| paint.background() != surface)
        })
        .unwrap_or(fallback)
}

/// The first candidate colour that reaches `minimum` on every given surface.
fn ink(
    minimum: f64,
    surfaces: &[Rgb],
    candidates: impl IntoIterator<Item = Option<Rgb>>,
    fallback: Rgb,
) -> Rgb {
    candidates
        .into_iter()
        .flatten()
        .find(|color| surfaces.iter().all(|surface| contrast(*color, *surface) >= minimum))
        .unwrap_or(fallback)
}

fn colour(color: Option<ThemeColor>) -> Option<Rgb> {
    color.and_then(rgb)
}

fn page(theme: &Theme) -> Option<Paint> {
    let backgrounds: Vec<Rgb> = [
        "ui.background",
        "ui.help",
        "ui.popup",
        "ui.statusline",
        "ui.menu",
        "ui.window",
        "ui.statusline.normal",
        "ui.cursor.primary",
    ]
    .iter()
    .filter_map(|scope| colour(theme.style_from_scopes(&[*scope]).background))
    .collect();
    // Helix paints `ui.background` (fg included) first, then patches `ui.text` over it.
    let foregrounds: Vec<Rgb> = [
        "ui.text",
        "ui.background",
        "ui.help",
        "ui.statusline",
        "ui.menu",
        "ui.linenr",
    ]
        .iter()
        .filter_map(|scope| colour(theme.style_from_scopes(&[*scope]).foreground))
        .collect();
    let first = Paint {
        background: *backgrounds.first()?,
        foreground: *foregrounds.first()?,
        reversed: false,
    };
    let candidates = backgrounds.iter().flat_map(|background| {
        foregrounds.iter().map(|foreground| Paint {
            background: *background,
            foreground: *foreground,
            reversed: false,
        })
    });
    Some(choose(candidates, None, first))
}

/// A diagnostic tone as helix shows it: gutter and statusline ink first, then the
/// diagnostic's own underline, text or fill colour.
struct Tone {
    text: Rgb,
    surface: Paint,
    fill: Paint,
}

/// `panels` are the backgrounds the coloured text appears on: page, cards and popups.
fn tone(theme: &Theme, page: Paint, panels: &[Rgb], ink_scopes: &[&str], diagnostic: &str) -> Tone {
    let page_background = page.background();
    let diagnostic_style = theme.try_get_exact(diagnostic).cloned().unwrap_or_default();
    let filled = colour(diagnostic_style.background).is_some();
    let mut candidates: Vec<Option<Rgb>> = ink_scopes
        .iter()
        .map(|scope| theme.try_get_exact(scope).and_then(|style| colour(style.foreground)))
        .collect();
    candidates.push(colour(diagnostic_style.underline_color));
    if !filled {
        candidates.push(colour(diagnostic_style.foreground));
    }
    candidates.push(colour(diagnostic_style.background));
    let text = ink(VISIBLE, panels, candidates, page.foreground());
    let plain = Paint {
        background: page_background,
        foreground: text,
        reversed: false,
    };
    // Banners hold whole sentences, so their text needs full contrast.
    let surface = choose(
        filled
            .then(|| page.patch(&diagnostic_style))
            .into_iter()
            .chain([plain]),
        None,
        page,
    );
    // A filled badge carries text, so the hue needs a page colour that reads on it.
    let on_hue = |foreground: Rgb| Paint {
        background: text,
        foreground,
        reversed: false,
    };
    let fill = choose(
        [surface, on_hue(page_background), on_hue(page.foreground())],
        Some(page_background),
        page.inverted(),
    );
    Tone {
        text,
        surface,
        fill,
    }
}

fn project_theme(theme: &Theme) -> Result<ResolvedTheme, String> {
    let page = page(theme).ok_or_else(|| {
        format!(
            "Theme '{}' must supply a GUI background and foreground",
            theme.name()
        )
    })?;
    if !page.readable() {
        return Err(format!(
            "Theme '{}' has no readable text on its own background",
            theme.name()
        ));
    }
    let background = page.background();
    let get = |scope: &str| theme.get(scope);
    let first = |scopes: &[&str]| first_scope(theme, scopes);
    let foreground = |scope: &str| theme.try_get_exact(scope).and_then(|style| colour(style.foreground));
    let fill = |scope: &str| theme.try_get_exact(scope).and_then(|style| colour(style.background));

    let panel = |scopes: &[&str]| {
        choose(
            scopes.iter().filter_map(|scope| theme.try_get_exact(scope))
                .map(|style| page.patch(style))
                .filter(|paint| contrast(paint.background(), page.foreground()) >= READABLE),
            None,
            page,
        )
    };
    let card = panel(&["ui.popup", "ui.menu"]);
    let popover = panel(&["ui.menu", "ui.popup"]);
    let muted = ink(
        READABLE,
        &[page.foreground()],
        [fill("gui.muted"), fill("ui.statusline.inactive"), Some(card.background())],
        background,
    );
    let panels = [background, muted, card.background(), popover.background()];
    let secondary_text = ["ui.text.inactive", "ui.bufferline", "ui.statusline"].map(foreground);
    let muted_foreground = ink(READABLE, &panels, secondary_text, page.foreground());

    let statusline = choose([page.patch(&get("ui.statusline"))], None, page);
    let on_accent = |color| Paint { background: color, foreground: background, reversed: false };
    let mode_accent = |scope: &str| foreground(scope).filter(|_| fill(scope).is_none());
    let mode = |scope: &str| {
        choose(
            [statusline.patch(&get(scope))].into_iter().chain(mode_accent(scope).map(on_accent)),
            Some(statusline.background()),
            statusline.inverted(),
        )
    };
    let normal = mode("ui.statusline.normal");
    let insert = mode("ui.statusline.insert");
    let select = mode("ui.statusline.select");

    // Catppuccin puts its accent on the active tab underline. Other themes use
    // focused text or a foreground-only normal mode, leaving the bar neutral.
    let tab_accent = theme.try_get_exact("ui.bufferline.active")
        .and_then(|style| colour(style.underline_color));
    let focus_text = foreground("ui.text.focus").filter(|color| *color != page.foreground());
    let accent_fill = |color: Rgb| {
        panels.iter().all(|surface| contrast(color, *surface) >= VISIBLE)
            .then_some(on_accent(color))
    };
    let links = ["markup.link.text", "markup.link.url", "ui.text.directory"].map(foreground);
    let primary = choose(
        [
            theme.try_get_exact("gui.primary").map(|style| page.patch(style)),
            tab_accent.and_then(accent_fill),
            focus_text.and_then(accent_fill),
            mode_accent("ui.statusline.normal").and_then(accent_fill),
            theme.try_get_exact("ui.statusline.normal").map(|style| statusline.patch(style)),
        ]
        .into_iter()
        .flatten()
        .chain(links.into_iter().flatten().filter_map(accent_fill))
        .chain([statusline]),
        Some(background),
        page.inverted(),
    );
    let link_colors = [focus_text].into_iter().chain(links).chain([Some(primary.background())]);
    let primary_text = ink(
        READABLE,
        &panels,
        link_colors.clone(),
        ink(VISIBLE, &panels, link_colors, page.foreground()),
    );

    let selection_style = first(&["ui.selection.primary", "ui.selection"]);
    let cursorline_style = first(&["ui.cursorline.primary", "ui.cursorline"]);
    let menu_selected = first(&["ui.menu.selected"]);
    let cursorline = choose(
        [page.patch(&cursorline_style), page.patch(&selection_style)],
        Some(background),
        page.inverted(),
    );
    let linenr_selected = ink(
        VISIBLE,
        &[cursorline.background()],
        [foreground("ui.linenr.selected"), Some(primary_text)],
        cursorline.foreground(),
    );
    let selection = choose(
        [page.patch(&selection_style), page.patch(&menu_selected), primary],
        Some(background),
        page.inverted(),
    );
    let cursor = choose(
        [page.patch(&first(&["ui.cursor.primary", "ui.cursor"]))],
        Some(background),
        page.inverted(),
    );
    let focus_colors = [
        foreground("gui.ring"), tab_accent, fill("ui.cursor.primary.normal"),
        Some(primary.background()), Some(cursor.background()),
    ];
    let ring = ink(VISIBLE, &[background], focus_colors, page.foreground());
    let accent = choose(
        [
            popover.patch(&menu_selected),
            popover.patch(&selection_style),
            popover.patch(&cursorline_style),
        ],
        Some(popover.background()),
        popover.inverted(),
    );
    let sidebar = choose(
        theme.try_get_exact("ui.gutter").filter(|style| colour(style.background).is_some())
            .map(|style| page.patch(style)),
        None,
        statusline,
    );
    let sidebar_selected = choose(
        theme.try_get_exact("gui.sidebar.selected").map(|style| sidebar.patch(style)).into_iter()
            .chain(theme.try_get_exact("ui.menu.selected").map(|style| page.patch(style)))
            .chain([selection]),
        Some(sidebar.background()),
        sidebar.inverted(),
    );
    let sidebar_hover = [cursorline, card, page, accent].into_iter()
        .find(|paint| paint.background() != sidebar.background()
            && paint.background() != sidebar_selected.background())
        .unwrap_or(sidebar_selected);
    let tab = choose(
        [
            theme.try_get_exact("ui.bufferline").map(|style| page.patch(style)),
            Some(page.patch(&get("ui.statusline.inactive"))),
        ]
        .into_iter()
        .flatten(),
        None,
        statusline,
    );
    let tab_active = choose(
        [
            theme.try_get_exact("ui.bufferline.active").map(|style| page.patch(style)),
            Some(page),
        ]
        .into_iter()
        .flatten(),
        Some(tab.background()),
        tab.inverted(),
    );
    let border = colour(theme.style_from_scopes(&["ui.virtual.whitespace", "ui.window"]).foreground)
        .unwrap_or(cursorline.background());
    let input = ink(
        VISIBLE,
        &panels,
        [Some(border)].into_iter().chain(secondary_text),
        page.foreground(),
    );

    let mut variables = Variables::default();
    variables.pair("--background", "--foreground", page);
    variables.pair("--card", "--card-foreground", card);
    variables.pair("--popover", "--popover-foreground", popover);
    variables.pair("--primary", "--primary-foreground", primary);
    variables.pair("--secondary", "--secondary-foreground", cursorline);
    variables.pair("--accent", "--accent-foreground", accent);
    variables.pair("--primary-surface", "--primary-surface-foreground", accent);
    variables.pair("--sidebar", "--sidebar-foreground", sidebar);
    variables.pair("--sidebar-primary", "--sidebar-primary-foreground", sidebar_selected);
    variables.pair("--sidebar-accent", "--sidebar-accent-foreground", sidebar_hover);
    variables.pair("--statusline", "--statusline-foreground", statusline);
    variables.pair("--statusline-normal", "--statusline-normal-foreground", normal);
    variables.pair("--statusline-insert", "--statusline-insert-foreground", insert);
    variables.pair("--statusline-select", "--statusline-select-foreground", select);
    variables.pair("--cursorline", "--cursorline-foreground", cursorline);
    variables.pair("--selection", "--selection-foreground", selection);
    variables.pair("--cursor", "--cursor-foreground", cursor);
    variables.pair("--bufferline", "--bufferline-foreground", tab);
    variables.pair("--bufferline-active", "--bufferline-active-foreground", tab_active);
    for (name, ink_scopes, diagnostic) in [
        ("success", &["diff.plus", "string"][..], "diagnostic.hint"),
        ("warning", &["warning"][..], "diagnostic.warning"),
        ("destructive", &["error"][..], "diagnostic.error"),
    ] {
        let tone = tone(theme, page, &panels, ink_scopes, diagnostic);
        variables.set(&format!("--{name}-text"), tone.text);
        variables.pair(
            &format!("--{name}-surface"),
            &format!("--{name}-surface-foreground"),
            tone.surface,
        );
        variables.pair(&format!("--{name}"), &format!("--{name}-foreground"), tone.fill);
    }
    variables.set("--linenr-selected", linenr_selected);
    variables.set("--primary-text", primary_text);
    variables.set("--muted", muted);
    variables.set("--muted-foreground", muted_foreground);
    variables.set(
        "--sidebar-muted-foreground",
        ink(
            READABLE,
            &[sidebar.background()],
            [foreground("gui.sidebar.inactive")].into_iter().chain(secondary_text),
            sidebar.foreground(),
        ),
    );
    variables.set("--border", border);
    variables.set("--input", foreground("gui.input").unwrap_or(input));
    variables.set("--sidebar-border", foreground("gui.sidebar.border").unwrap_or(border));
    variables.set("--ring", ring);
    variables.set(
        "--sidebar-ring",
        ink(VISIBLE, &[sidebar.background()], focus_colors, sidebar.foreground()),
    );
    for (name, scopes) in [
        ("keyword", &["keyword"][..]),
        ("string", &["string"][..]),
        ("number", &["constant.numeric", "constant"][..]),
        ("constant", &["constant.builtin", "constant"][..]),
        ("function", &["function", "function.builtin"][..]),
        ("variable", &["variable"][..]),
        ("type", &["type"][..]),
        ("comment", &["comment"][..]),
        ("operator", &["operator", "punctuation"][..]),
    ] {
        variables.set(
            &format!("--syntax-{name}"),
            colour(theme.style_from_scopes(scopes).foreground).unwrap_or(page.foreground()),
        );
    }
    let (red, green, blue) = background;
    let dark =
        0.2126 * f64::from(red) + 0.7152 * f64::from(green) + 0.0722 * f64::from(blue) < 128.0;
    Ok(ResolvedTheme {
        name: theme.name().to_string(),
        variables: variables.0,
        dark,
    })
}

#[derive(Default)]
struct Variables(BTreeMap<String, String>);

impl Variables {
    fn set(&mut self, name: &str, color: Rgb) {
        self.0.insert(name.to_string(), hsl_text(color));
    }

    fn pair(&mut self, background: &str, foreground: &str, paint: Paint) {
        self.set(background, paint.background());
        self.set(foreground, paint.foreground());
    }
}

fn parsed_theme(app: &tauri::AppHandle, name: &str) -> Result<Theme, String> {
    let root = read_theme_value(app, name)?;
    let merged =
        ux_config::theme::resolve_inheritance(name, &root, |parent| read_theme_value(app, parent))
            .map_err(inheritance_error)?;
    ux_config::theme::parse_theme_value(name, &merged).map_err(crate::commands::command_error)
}

pub fn validate_theme(app: &tauri::AppHandle, name: &str) -> Result<(), String> {
    project_theme(&parsed_theme(app, name)?).map(|_| ())
}

#[tauri::command]
pub fn resolve_theme(app: tauri::AppHandle, name: String) -> Result<ResolvedTheme, String> {
    project_theme(&parsed_theme(&app, &name)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn variables(name: &str, source: &str) -> BTreeMap<String, String> {
        let theme = ux_config::theme::parse_theme(name, source).unwrap();
        project_theme(&theme).unwrap().variables
    }

    fn rgb_of(value: &str) -> Rgb {
        let parts: Vec<f64> = value
            .split(' ')
            .map(|part| part.trim_end_matches('%').parse().unwrap())
            .collect();
        let (hue, saturation, lightness) = (parts[0], parts[1] / 100.0, parts[2] / 100.0);
        let chroma = (1.0 - (2.0 * lightness - 1.0).abs()) * saturation;
        let sector = hue / 60.0;
        let x = chroma * (1.0 - (sector % 2.0 - 1.0).abs());
        let (red, green, blue) = match sector as u32 {
            0 => (chroma, x, 0.0),
            1 => (x, chroma, 0.0),
            2 => (0.0, chroma, x),
            3 => (0.0, x, chroma),
            4 => (x, 0.0, chroma),
            _ => (chroma, 0.0, x),
        };
        let channel = |value: f64| ((value + lightness - chroma / 2.0) * 255.0).round() as u8;
        (channel(red), channel(green), channel(blue))
    }

    /// Every pair and ink the stylesheet paints at full text contrast.
    const READABLE_PAIRS: &[(&str, &str)] = &[
        ("--background", "--foreground"),
        ("--card", "--card-foreground"),
        ("--popover", "--popover-foreground"),
        ("--primary", "--primary-foreground"),
        ("--secondary", "--secondary-foreground"),
        ("--accent", "--accent-foreground"),
        ("--primary-surface", "--primary-surface-foreground"),
        ("--sidebar", "--sidebar-foreground"),
        ("--sidebar", "--sidebar-muted-foreground"),
        ("--sidebar-primary", "--sidebar-primary-foreground"),
        ("--sidebar-accent", "--sidebar-accent-foreground"),
        ("--statusline", "--statusline-foreground"),
        ("--statusline-normal", "--statusline-normal-foreground"),
        ("--statusline-insert", "--statusline-insert-foreground"),
        ("--statusline-select", "--statusline-select-foreground"),
        ("--cursorline", "--cursorline-foreground"),
        ("--selection", "--selection-foreground"),
        ("--cursor", "--cursor-foreground"),
        ("--bufferline", "--bufferline-foreground"),
        ("--bufferline-active", "--bufferline-active-foreground"),
        ("--background", "--muted-foreground"),
        ("--muted", "--muted-foreground"),
        ("--muted", "--foreground"),
        ("--card", "--muted-foreground"),
        ("--popover", "--muted-foreground"),
        ("--success", "--success-foreground"),
        ("--success-surface", "--success-surface-foreground"),
        ("--warning", "--warning-foreground"),
        ("--warning-surface", "--warning-surface-foreground"),
        ("--destructive", "--destructive-foreground"),
        ("--destructive-surface", "--destructive-surface-foreground"),
    ];

    /// Coloured state text, which helix shows at lower contrast than plain text.
    const VISIBLE_INKS: &[(&str, &str)] = &[
        ("--cursorline", "--linenr-selected"),
        ("--background", "--primary-text"),
        ("--background", "--success-text"),
        ("--background", "--warning-text"),
        ("--background", "--destructive-text"),
        ("--card", "--primary-text"),
        ("--card", "--success-text"),
        ("--card", "--warning-text"),
        ("--card", "--destructive-text"),
        ("--popover", "--primary-text"),
        ("--popover", "--success-text"),
        ("--popover", "--warning-text"),
        ("--popover", "--destructive-text"),
    ];

    /// Highlights that must stand apart from the surface they mark.
    const DISTINCT_SURFACES: &[(&str, &str)] = &[
        ("--cursorline", "--background"),
        ("--selection", "--background"),
        ("--cursor", "--background"),
        ("--accent", "--popover"),
        ("--sidebar-primary", "--sidebar"),
        ("--bufferline-active", "--bufferline"),
        ("--statusline-normal", "--statusline"),
        ("--statusline-insert", "--statusline"),
        ("--statusline-select", "--statusline"),
    ];

    fn assert_visible(name: &str, palette: &BTreeMap<String, String>) {
        let color = |key: &str| {
            rgb_of(
                palette
                    .get(key)
                    .unwrap_or_else(|| panic!("{name}: missing {key}")),
            )
        };
        for (pairs, minimum) in [(READABLE_PAIRS, READABLE), (VISIBLE_INKS, VISIBLE)] {
            for (background, foreground) in pairs {
                let ratio = contrast(color(background), color(foreground));
                assert!(
                    ratio >= minimum - 0.05,
                    "{name}: {foreground} on {background} reaches only {ratio:.2}"
                );
            }
        }
        for (highlight, surface) in DISTINCT_SURFACES {
            assert_ne!(
                palette.get(*highlight),
                palette.get(*surface),
                "{name}: {highlight} disappears on {surface}"
            );
        }
        assert!(
            contrast(color("--ring"), color("--background")) >= 3.0 - 0.05,
            "{name}: focus ring disappears"
        );
    }

    #[test]
    fn gui_borders_prefer_virtual_guides_to_editor_window_lines() {
        let palette = variables(
            "borders",
            r##"
      "ui.background" = { bg = "#1e1e2e" }
      "ui.text" = "#cdd6f4"
      "ui.virtual" = "#6c7086"
      "ui.window" = "#11111b"
    "##,
        );
        let expected = hsl(ThemeColor::Rgb(108, 112, 134));
        for key in ["--border", "--input", "--sidebar-border"] {
            assert_eq!(palette.get(key), expected.as_ref(), "{key}");
        }
    }

    #[test]
    fn t3_themes_preserve_desktop_colors_and_readable_pairs() {
        for family in ["code", "chat", "grove", "ocean", "ember", "iris"] {
            for (appearance, dark) in [("dark", true), ("light", false)] {
                let name = format!("t3_{family}_{appearance}");
                let source = bundled_theme(&name).unwrap();
                let theme = ux_config::theme::parse_theme_value(&name, &source).unwrap();
                let resolved = project_theme(&theme).unwrap();
                assert_eq!(resolved.dark, dark, "{name}");
                assert_visible(&name, &resolved.variables);
                for (key, role) in [
                    ("--background", "canvas"),
                    ("--foreground", "text"),
                    ("--primary", "messageAction"),
                    ("--ring", "focus"),
                    ("--muted", "muted"),
                    ("--muted-foreground", "mutedForeground"),
                    ("--input", "input"),
                    ("--selection", "terminalSelection"),
                    ("--sidebar", "sidebar"),
                    ("--sidebar-primary", "sidebarRowSelected"),
                    ("--sidebar-muted-foreground", "sidebarMutedForeground"),
                    ("--sidebar-border", "sidebarBorder"),
                ] {
                    let (r, g, b) = rgb_of(&resolved.variables[key]);
                    let expected = source["palette"][role].as_str().unwrap();
                    assert_eq!(format!("#{r:02x}{g:02x}{b:02x}"), expected, "{name}: {key}");
                }
            }
        }
    }

    #[test]
    fn editor_accents_use_the_resolved_palette_for_each_variant() {
        let directory = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../client/runtime/themes");
        let load = |name: &str| {
            let source = std::fs::read_to_string(directory.join(format!("{name}.toml"))).unwrap();
            toml::from_str::<toml::Value>(&source)
        };
        let check = |name: &str, roles: &[(&str, &str)]| {
            let source = ux_config::theme::resolve_inheritance(name, &load(name).unwrap(), load).unwrap();
            let theme = ux_config::theme::parse_theme_value(name, &source).unwrap();
            let colors = project_theme(&theme).unwrap().variables;
            assert_visible(name, &colors);
            assert_ne!(colors["--sidebar-primary"], colors["--sidebar-accent"], "{name}");
            for &(key, role) in roles {
                let (r, g, b) = rgb_of(&colors[key]);
                let expected = source["palette"][role].as_str().unwrap();
                assert_eq!(format!("#{r:02x}{g:02x}{b:02x}"), expected, "{name}: {key}");
            }
        };

        for variant in ["mocha", "macchiato", "frappe", "latte"] {
            check(&format!("catppuccin_{variant}"), &[
                ("--background", "base"), ("--foreground", "text"),
                ("--primary", "mauve"), ("--primary-foreground", "base"),
                ("--ring", "mauve"), ("--sidebar", "mantle"),
                ("--sidebar-accent", "cursorline"),
            ]);
        }
        check("catppuccin_macchiato", &[
            ("--primary-text", "lavender"), ("--muted-foreground", "subtext0"),
            ("--card", "surface0"), ("--popover", "surface0"),
            ("--selection", "surface1"), ("--sidebar-primary", "surface1"),
            ("--success-text", "green"), ("--warning-text", "yellow"),
            ("--destructive-text", "red"),
        ]);
        check("gruvbox", &[("--primary", "green1"), ("--selection", "bg3")]);
        for variant in ["vivendi", "operandi"] {
            check(&format!("modus_{variant}_deuteranopia"), &[
                ("--primary", "blue-warmer"), ("--ring", "blue-intense"),
                ("--sidebar-primary", "bg-completion"),
            ]);
        }
    }

    #[test]
    fn bundled_themes_paint_readable_pairs_using_only_their_colors() {
        let directory =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../client/runtime/themes");
        let mut count = 0;
        let mut rejected = BTreeSet::new();
        for entry in std::fs::read_dir(&directory).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|value| value.to_str()) != Some("toml") {
                continue;
            }
            let name = path.file_stem().unwrap().to_str().unwrap();
            let value: toml::Value =
                toml::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
            let merged = ux_config::theme::resolve_inheritance(
                name,
                &value,
                |parent| -> Result<toml::Value, String> {
                    let source =
                        std::fs::read_to_string(directory.join(format!("{parent}.toml")))
                            .map_err(|error| error.to_string())?;
                    toml::from_str(&source).map_err(|error: toml::de::Error| error.to_string())
                },
            )
            .unwrap();
            let Ok(theme) = ux_config::theme::parse_theme_value(name, &merged) else {
                rejected.insert(name.to_string());
                continue;
            };
            let Ok(resolved) = project_theme(&theme) else {
                rejected.insert(name.to_string());
                continue;
            };
            let supplied: BTreeSet<String> = theme
                .styles()
                .values()
                .flat_map(|style| [style.foreground, style.background, style.underline_color])
                .flatten()
                .filter_map(hsl)
                .collect();
            for (key, value) in &resolved.variables {
                assert!(supplied.contains(value), "{name}: {key} invented {value}");
            }
            assert_visible(name, &resolved.variables);
            count += 1;
        }
        println!("rejected: {rejected:?}");
        assert!(
            count >= 210,
            "Expected the bundled theme corpus, found {count}"
        );
    }

    #[test]
    fn incomplete_or_invisible_custom_themes_are_rejected_before_application() {
        for source in [
            r##""ui.text" = "#ffffff""##,
            r##""ui.background" = { bg = "#ffffff" }
           "ui.text" = "#ffffff""##,
        ] {
            let theme = ux_config::theme::parse_theme("incomplete", source).unwrap();
            assert!(project_theme(&theme).is_err());
        }
    }

    #[test]
    fn acme_keeps_its_own_pairs() {
        let palette = variables(
            "acme",
            include_str!("../../../../client/runtime/themes/acme.toml"),
        );
        for (key, color) in [
            ("--destructive", ThemeColor::Rgb(160, 52, 47)),
            ("--destructive-foreground", ThemeColor::Rgb(255, 255, 255)),
            ("--destructive-surface", ThemeColor::Rgb(160, 52, 47)),
            (
                "--destructive-surface-foreground",
                ThemeColor::Rgb(255, 255, 255),
            ),
            ("--destructive-text", ThemeColor::Rgb(160, 52, 47)),
            ("--warning", ThemeColor::Rgb(240, 173, 78)),
            ("--warning-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--accent", ThemeColor::Rgb(238, 238, 158)),
            ("--accent-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--sidebar-primary", ThemeColor::Rgb(238, 238, 158)),
            ("--sidebar-primary-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--primary", ThemeColor::Rgb(174, 238, 238)),
            ("--primary-foreground", ThemeColor::Rgb(0, 0, 0)),
            // The active field row is helix's cursorline with its selected line number.
            ("--cursorline", ThemeColor::Rgb(174, 238, 238)),
            ("--cursorline-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--linenr-selected", ThemeColor::Rgb(0, 0, 0)),
            // Tabs are helix's bufferline.
            ("--bufferline", ThemeColor::Rgb(174, 238, 238)),
            ("--bufferline-active", ThemeColor::Rgb(255, 255, 234)),
            ("--bufferline-active-foreground", ThemeColor::Rgb(0, 0, 0)),
        ] {
            assert_eq!(palette.get(key), hsl(color).as_ref(), "{key}");
        }
    }

    #[test]
    fn terminal_theme_resolves_missing_base_colors_and_reversed_selection() {
        let palette = variables(
            "base16_terminal",
            include_str!("../../../../client/runtime/themes/base16_terminal.toml"),
        );
        assert_eq!(palette.get("--background"), hsl(ThemeColor::Black).as_ref());
        assert_eq!(palette.get("--foreground"), hsl(ThemeColor::White).as_ref());
        assert_eq!(
            palette.get("--card-foreground"),
            palette.get("--foreground")
        );
        assert_ne!(palette.get("--card"), palette.get("--card-foreground"));
        assert_ne!(palette.get("--accent"), palette.get("--popover"));
        assert_ne!(
            palette.get("--sidebar-primary"),
            palette.get("--sidebar-primary-foreground")
        );
    }

    #[test]
    fn explicit_terminal_defaults_do_not_hide_usable_ui_colors() {
        let palette = variables(
            "terminal",
            r##"
      "ui.background" = { bg = "default" }
      "ui.text" = "default"
      "ui.help" = { bg = "#112233", fg = "#ddeeff" }
      "ui.menu.selected" = { modifiers = ["reversed"] }
    "##,
        );
        assert_eq!(
            palette.get("--background"),
            hsl(ThemeColor::Rgb(17, 34, 51)).as_ref()
        );
        assert_eq!(
            palette.get("--foreground"),
            hsl(ThemeColor::Rgb(221, 238, 255)).as_ref()
        );
        assert_eq!(palette.get("--accent"), palette.get("--foreground"));
        assert_eq!(
            palette.get("--accent-foreground"),
            palette.get("--background")
        );
    }

    #[test]
    fn reversed_styles_swap_the_patched_cell_when_drawn() {
        let page = Paint {
            background: (255, 255, 234),
            foreground: (0, 0, 0),
            reversed: false,
        };
        let reversed = ThemeStyle {
            modifiers: vec![ThemeModifier::Reversed],
            ..ThemeStyle::default()
        };
        let painted = page.patch(&reversed).patch(&ThemeStyle {
            background: Some(ThemeColor::Rgb(1, 2, 3)),
            ..ThemeStyle::default()
        });
        assert_eq!(painted.background(), (0, 0, 0));
        assert_eq!(painted.foreground(), (1, 2, 3));
    }

    #[test]
    fn fill_colours_are_never_used_as_text_unless_readable() {
        // A dark error tint meant as a background must not become the error text.
        let palette = variables(
            "tinted",
            r##"
      "ui.background" = { bg = "#1e1e1e" }
      "ui.text" = "#dddddd"
      "error" = "#ff6060"
      "diagnostic.error" = { bg = "#3a1e1e" }
    "##,
        );
        assert_eq!(
            palette.get("--destructive-text"),
            hsl(ThemeColor::Rgb(255, 96, 96)).as_ref()
        );
    }

    #[test]
    fn partial_styles_do_not_borrow_unrelated_foregrounds() {
        let palette = variables(
            "partial",
            r##"
      "ui.background" = { bg = "#ffffff" }
      "ui.text" = "#000000"
      "ui.statusline.normal" = { bg = "#cccccc" }
      "ui.cursor.primary" = { bg = "#ff0000", fg = "#00ff00" }
      "diagnostic.warning" = { modifiers = ["underlined"] }
      "warning" = "#aa5500"
    "##,
        );
        assert_eq!(
            palette.get("--primary-foreground"),
            hsl(ThemeColor::Rgb(0, 0, 0)).as_ref()
        );
        assert_eq!(
            palette.get("--warning"),
            hsl(ThemeColor::Rgb(170, 85, 0)).as_ref()
        );
        assert_eq!(
            palette.get("--warning-foreground"),
            hsl(ThemeColor::Rgb(255, 255, 255)).as_ref()
        );
        assert_eq!(
            palette.get("--warning-surface-foreground"),
            palette.get("--warning")
        );
    }
}
