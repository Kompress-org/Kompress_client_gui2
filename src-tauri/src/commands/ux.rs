use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use tauri::Manager;
use ux_config::theme::{Theme, ThemeColor, ThemeInheritanceError, ThemeModifier, ThemeStyle};

#[derive(Debug, Serialize)]
pub struct ResolvedTheme {
    pub name: String,
    pub variables: BTreeMap<String, String>,
    pub dark: bool,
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
    names.into_iter().collect()
}

fn find_theme(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    if name.is_empty() || Path::new(name).components().count() != 1 {
        return Err("Theme name must not contain a path".into());
    }
    for directory in theme_directories(app) {
        let path = directory.join(format!("{name}.toml"));
        if path.is_file() {
            return Ok(path);
        }
    }
    Err(format!("Theme '{name}' was not found"))
}

fn read_theme_value(app: &tauri::AppHandle, name: &str) -> Result<toml::Value, String> {
    let path = find_theme(app, name)?;
    let source = std::fs::read_to_string(&path)
        .map_err(|error| format!("Failed to read theme '{}': {error}", path.display()))?;
    toml::from_str(&source)
        .map_err(|error| format!("Failed to parse theme '{}': {error}", path.display()))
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

fn hsl(color: ThemeColor) -> Option<String> {
    let (red, green, blue) = rgb(color)?;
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
    Some(format!(
        "{hue} {}% {}%",
        saturation * 100.0,
        lightness * 100.0
    ))
}

fn foreground(theme: &Theme, scopes: &[&str]) -> Option<ThemeColor> {
    theme.style_from_scopes(scopes).foreground
}

fn background(theme: &Theme, scopes: &[&str]) -> Option<ThemeColor> {
    theme.style_from_scopes(scopes).background
}

fn insert(variables: &mut BTreeMap<String, String>, name: &str, color: Option<ThemeColor>) {
    if let Some(value) = color.and_then(hsl) {
        variables.insert(name.to_string(), value);
    }
}

fn gui_style(theme: &Theme, scopes: &[&str]) -> ThemeStyle {
    scopes
        .iter()
        .filter_map(|scope| theme.try_get(scope))
        .find(|style| {
            style.foreground.and_then(rgb).is_some()
                || style.background.and_then(rgb).is_some()
                || style.modifiers.contains(&ThemeModifier::Reversed)
        })
        .unwrap_or_default()
}

fn gui_pair(
    style: ThemeStyle,
    base_background: Option<ThemeColor>,
    base_foreground: Option<ThemeColor>,
) -> (Option<ThemeColor>, Option<ThemeColor>) {
    let background = style
        .background
        .filter(|color| rgb(*color).is_some())
        .or(base_background);
    let foreground = style
        .foreground
        .filter(|color| rgb(*color).is_some())
        .or(base_foreground);
    if style.modifiers.contains(&ThemeModifier::Reversed) {
        (foreground, background)
    } else {
        (background, foreground)
    }
}

fn project_theme(theme: &Theme) -> ResolvedTheme {
    let base_background = [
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
    .find_map(|scope| background(theme, &[*scope]).filter(|color| rgb(*color).is_some()));
    let base_foreground = [
        "ui.text",
        "ui.help",
        "ui.statusline",
        "ui.menu",
        "ui.linenr",
    ]
    .iter()
    .find_map(|scope| foreground(theme, &[*scope]).filter(|color| rgb(*color).is_some()));
    let (card_background, card_foreground) = gui_pair(
        gui_style(theme, &["ui.popup", "ui.menu"]),
        base_background,
        base_foreground,
    );
    let (popover_background, popover_foreground) = gui_pair(
        gui_style(theme, &["ui.menu", "ui.popup"]),
        base_background,
        base_foreground,
    );
    let (primary, primary_foreground) = gui_pair(
        gui_style(
            theme,
            &[
                "ui.statusline.normal",
                "ui.cursor.primary",
                "ui.menu.selected",
            ],
        ),
        base_background,
        base_foreground,
    );
    let (muted, secondary_foreground) = gui_pair(
        gui_style(theme, &["ui.cursorline", "ui.selection"]),
        base_background,
        base_foreground,
    );
    let muted_foreground = foreground(theme, &["ui.text.inactive"]).or(base_foreground);
    let (accent, accent_foreground) = gui_pair(
        gui_style(theme, &["ui.menu.selected", "ui.selection"]),
        popover_background,
        popover_foreground,
    );
    let border = foreground(theme, &["ui.virtual.whitespace", "ui.window"]).or(muted);
    let (sidebar_background, sidebar_foreground) = gui_pair(
        gui_style(theme, &["ui.statusline"]),
        base_background,
        base_foreground,
    );
    let mut variables = BTreeMap::new();
    insert(&mut variables, "--background", base_background);
    insert(&mut variables, "--foreground", base_foreground);
    insert(&mut variables, "--card", card_background);
    insert(&mut variables, "--card-foreground", card_foreground);
    insert(&mut variables, "--popover", popover_background);
    insert(&mut variables, "--popover-foreground", popover_foreground);
    insert(&mut variables, "--primary", primary);
    insert(&mut variables, "--primary-foreground", primary_foreground);
    insert(
        &mut variables,
        "--primary-text",
        foreground(theme, &["ui.text.focus", "ui.text"]).or(base_foreground),
    );
    for (name, scopes) in [
        ("success", &["diff.plus", "hint", "string"][..]),
        ("warning", &["diagnostic.warning", "warning"][..]),
        ("destructive", &["diagnostic.error", "error"][..]),
    ] {
        let style = gui_style(theme, scopes);
        let has_background = style.background.and_then(rgb).is_some()
            || style.modifiers.contains(&ThemeModifier::Reversed);
        let (surface, text) = gui_pair(style, base_background, base_foreground);
        let (fill, on_fill) = if has_background {
            (surface, text)
        } else {
            (text, surface)
        };
        insert(&mut variables, &format!("--{name}"), fill);
        insert(&mut variables, &format!("--{name}-foreground"), on_fill);
        insert(&mut variables, &format!("--{name}-text"), fill);
        insert(&mut variables, &format!("--{name}-surface"), surface);
        insert(
            &mut variables,
            &format!("--{name}-surface-foreground"),
            text,
        );
    }
    insert(&mut variables, "--accent", accent);
    insert(&mut variables, "--accent-foreground", accent_foreground);
    insert(&mut variables, "--secondary", muted);
    insert(
        &mut variables,
        "--secondary-foreground",
        secondary_foreground,
    );
    insert(&mut variables, "--muted", card_background);
    insert(&mut variables, "--muted-foreground", muted_foreground);
    insert(&mut variables, "--border", border);
    insert(&mut variables, "--input", border);
    insert(&mut variables, "--ring", primary);
    insert(&mut variables, "--sidebar", sidebar_background);
    insert(&mut variables, "--sidebar-foreground", sidebar_foreground);
    let (sidebar_selection, sidebar_selection_foreground) = gui_pair(
        gui_style(
            theme,
            &["ui.selection.primary", "ui.selection", "ui.menu.selected"],
        ),
        base_background,
        base_foreground,
    );
    insert(&mut variables, "--sidebar-primary", sidebar_selection);
    insert(
        &mut variables,
        "--sidebar-primary-foreground",
        sidebar_selection_foreground,
    );
    insert(&mut variables, "--sidebar-accent", sidebar_selection);
    insert(
        &mut variables,
        "--sidebar-accent-foreground",
        sidebar_selection_foreground,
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
        insert(
            &mut variables,
            &format!("--syntax-{name}"),
            foreground(theme, scopes).or(base_foreground),
        );
    }
    let dark = base_background
        .and_then(rgb)
        .map(|(red, green, blue)| {
            0.2126 * f64::from(red) + 0.7152 * f64::from(green) + 0.0722 * f64::from(blue) < 128.0
        })
        .unwrap_or_else(|| theme.name().to_ascii_lowercase().contains("dark"));
    ResolvedTheme {
        name: theme.name().to_string(),
        variables,
        dark,
    }
}

fn parsed_theme(app: &tauri::AppHandle, name: &str) -> Result<Theme, String> {
    let root = read_theme_value(app, name)?;
    let merged =
        ux_config::theme::resolve_inheritance(name, &root, |parent| read_theme_value(app, parent))
            .map_err(inheritance_error)?;
    ux_config::theme::parse_theme_value(name, &merged).map_err(crate::commands::command_error)
}

fn checked_theme(theme: &Theme) -> Result<ResolvedTheme, String> {
    let resolved = project_theme(theme);
    for (background, foreground) in [
        ("--background", "--foreground"),
        ("--card", "--card-foreground"),
        ("--popover", "--popover-foreground"),
        ("--primary", "--primary-foreground"),
        ("--secondary", "--secondary-foreground"),
        ("--accent", "--accent-foreground"),
        ("--sidebar", "--sidebar-foreground"),
        ("--sidebar-primary", "--sidebar-primary-foreground"),
        ("--success", "--success-foreground"),
        ("--warning", "--warning-foreground"),
        ("--destructive", "--destructive-foreground"),
    ] {
        match (
            resolved.variables.get(background),
            resolved.variables.get(foreground),
        ) {
            (Some(bg), Some(fg)) if bg != fg => {}
            _ => {
                return Err(format!(
                    "Theme '{}' does not provide distinct colors for {foreground} on {background}",
                    theme.name()
                ));
            }
        }
    }
    Ok(resolved)
}

pub fn validate_theme(app: &tauri::AppHandle, name: &str) -> Result<(), String> {
    checked_theme(&parsed_theme(app, name)?).map(|_| ())
}

#[tauri::command]
pub fn resolve_theme(app: tauri::AppHandle, name: String) -> Result<ResolvedTheme, String> {
    let theme = parsed_theme(&app, &name)?;
    checked_theme(&theme)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gui_borders_prefer_virtual_guides_to_editor_window_lines() {
        let theme = ux_config::theme::parse_theme(
            "borders",
            r##"
      "ui.background" = { bg = "#1e1e2e" }
      "ui.text" = "#cdd6f4"
      "ui.virtual" = "#6c7086"
      "ui.window" = "#11111b"
    "##,
        )
        .unwrap();
        let palette = project_theme(&theme).variables;
        let expected = hsl(ThemeColor::Rgb(108, 112, 134));
        for key in ["--border", "--input", "--sidebar-border"] {
            assert_eq!(palette.get(key), expected.as_ref(), "{key}");
        }
    }

    #[test]
    fn bundled_themes_supply_distinct_gui_pairs_using_only_their_colors() {
        let directory =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../client/runtime/themes");
        let mut count = 0;
        for entry in std::fs::read_dir(&directory).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|value| value.to_str()) != Some("toml") {
                continue;
            }
            let name = path.file_stem().unwrap().to_str().unwrap();
            let value: toml::Value = std::fs::read_to_string(&path).unwrap().parse().unwrap();
            let merged = ux_config::theme::resolve_inheritance(
                name,
                &value,
                |parent| -> Result<toml::Value, String> {
                    std::fs::read_to_string(directory.join(format!("{parent}.toml")))
                        .map_err(|error| error.to_string())?
                        .parse()
                        .map_err(|error: toml::de::Error| error.to_string())
                },
            )
            .unwrap();
            let theme = ux_config::theme::parse_theme_value(name, &merged).unwrap();
            let palette = checked_theme(&theme).unwrap().variables;
            let supplied: BTreeSet<String> = theme
                .styles()
                .values()
                .flat_map(|style| [style.foreground, style.background, style.underline_color])
                .flatten()
                .filter_map(hsl)
                .collect();
            for (key, value) in &palette {
                assert!(supplied.contains(value), "{name}: {key} invented {value}");
            }
            for (background, foreground) in [
                ("--background", "--foreground"),
                ("--card", "--card-foreground"),
                ("--popover", "--popover-foreground"),
                ("--primary", "--primary-foreground"),
                ("--secondary", "--secondary-foreground"),
                ("--accent", "--accent-foreground"),
                ("--sidebar", "--sidebar-foreground"),
                ("--sidebar-primary", "--sidebar-primary-foreground"),
                ("--success", "--success-foreground"),
                ("--warning", "--warning-foreground"),
                ("--destructive", "--destructive-foreground"),
            ] {
                let bg = palette
                    .get(background)
                    .unwrap_or_else(|| panic!("{name}: missing {background}"));
                let fg = palette
                    .get(foreground)
                    .unwrap_or_else(|| panic!("{name}: missing {foreground}"));
                assert_ne!(bg, fg, "{name}: {foreground} disappears on {background}");
            }
            count += 1;
        }
        assert!(
            count >= 218,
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
            assert!(checked_theme(&theme).is_err());
        }
    }

    #[test]
    fn acme_diagnostics_and_selections_keep_their_pairs() {
        let value = include_str!("../../../../client/runtime/themes/acme.toml")
            .parse()
            .unwrap();
        let theme = ux_config::theme::parse_theme_value("acme", &value).unwrap();
        let palette = project_theme(&theme).variables;
        for (key, color) in [
            ("--destructive", ThemeColor::Rgb(160, 52, 47)),
            ("--destructive-foreground", ThemeColor::Rgb(255, 255, 255)),
            ("--destructive-surface", ThemeColor::Rgb(160, 52, 47)),
            (
                "--destructive-surface-foreground",
                ThemeColor::Rgb(255, 255, 255),
            ),
            ("--warning", ThemeColor::Rgb(240, 173, 78)),
            ("--warning-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--accent", ThemeColor::Rgb(238, 238, 158)),
            ("--accent-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--sidebar-primary", ThemeColor::Rgb(238, 238, 158)),
            ("--sidebar-primary-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--sidebar-accent", ThemeColor::Rgb(238, 238, 158)),
            ("--sidebar-accent-foreground", ThemeColor::Rgb(0, 0, 0)),
            ("--primary", ThemeColor::Rgb(174, 238, 238)),
            ("--primary-foreground", ThemeColor::Rgb(0, 0, 0)),
        ] {
            assert_eq!(palette.get(key), hsl(color).as_ref(), "{key}");
        }
    }

    #[test]
    fn terminal_theme_resolves_missing_base_colors_and_reversed_selection() {
        let theme = ux_config::theme::parse_theme(
            "base16_terminal",
            include_str!("../../../../client/runtime/themes/base16_terminal.toml"),
        )
        .unwrap();
        let palette = project_theme(&theme).variables;
        assert_eq!(palette.get("--background"), hsl(ThemeColor::Black).as_ref());
        assert_eq!(palette.get("--foreground"), hsl(ThemeColor::White).as_ref());
        assert_eq!(
            palette.get("--card-foreground"),
            palette.get("--foreground")
        );
        assert_ne!(palette.get("--card"), palette.get("--card-foreground"));
        assert_eq!(palette.get("--accent"), palette.get("--popover-foreground"));
        assert_eq!(palette.get("--accent-foreground"), palette.get("--popover"));
        assert_ne!(
            palette.get("--sidebar-primary"),
            palette.get("--sidebar-primary-foreground")
        );
    }

    #[test]
    fn explicit_terminal_defaults_do_not_hide_usable_ui_colors() {
        let theme = ux_config::theme::parse_theme(
            "terminal",
            r##"
      "ui.background" = { bg = "default" }
      "ui.text" = "default"
      "ui.help" = { bg = "#112233", fg = "#ddeeff" }
      "ui.menu.selected" = { modifiers = ["reversed"] }
    "##,
        )
        .unwrap();
        let palette = project_theme(&theme).variables;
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
    fn reversed_pairs_swap_only_the_supplied_colors() {
        let background = Some(ThemeColor::Rgb(255, 255, 234));
        let foreground = Some(ThemeColor::Rgb(0, 0, 0));
        let style = ThemeStyle {
            modifiers: vec![ThemeModifier::Reversed],
            ..ThemeStyle::default()
        };
        assert_eq!(
            gui_pair(style, background, foreground),
            (foreground, background)
        );
    }

    #[test]
    fn partial_styles_do_not_borrow_unrelated_foregrounds() {
        let value = r##"
      "ui.background" = { bg = "#ffffff" }
      "ui.text" = "#000000"
      "ui.statusline.normal" = { bg = "#cccccc" }
      "ui.cursor.primary" = { bg = "#ff0000", fg = "#00ff00" }
      "diagnostic.warning" = { modifiers = ["underlined"] }
      "warning" = "#aa5500"
    "##
        .parse()
        .unwrap();
        let theme = ux_config::theme::parse_theme_value("partial", &value).unwrap();
        let palette = project_theme(&theme).variables;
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
