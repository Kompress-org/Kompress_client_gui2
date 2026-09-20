use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use tauri::Manager;
use ux_config::theme::{Theme, ThemeColor, ThemeInheritanceError};

#[derive(Debug, Serialize)]
pub struct ResolvedTheme {
  pub name: String,
  pub variables: BTreeMap<String, String>,
  pub dark: bool,
}

fn theme_directories(app: &tauri::AppHandle) -> Vec<PathBuf> {
  let mut directories = Vec::new();
  if let Ok(path) = crate::storage::config_file() {
    if let Some(parent) = path.parent() { directories.push(parent.join("themes")); }
  }
  if let Ok(path) = crate::storage::state_dir() { directories.push(path.join("themes")); }
  if let Ok(path) = std::env::var("XDG_CONFIG_HOME") {
    directories.push(PathBuf::from(path).join("helix").join("themes"));
  } else if let Ok(path) = std::env::var("HOME") {
    directories.push(PathBuf::from(path).join(".config").join("helix").join("themes"));
  }
  if cfg!(debug_assertions) {
    directories.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../client/runtime/themes"));
  }
  if let Ok(path) = app.path().resource_dir() { directories.push(path.join("themes")); }
  directories
}

pub fn theme_names(app: &tauri::AppHandle) -> Vec<String> {
  let mut names = BTreeSet::new();
  for directory in theme_directories(app) {
    let Ok(entries) = std::fs::read_dir(directory) else { continue };
    for entry in entries.flatten() {
      let path = entry.path();
      if path.extension().and_then(|extension| extension.to_str()) != Some("toml") { continue; }
      if let Some(name) = path.file_stem().and_then(|name| name.to_str()) { names.insert(name.to_string()); }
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
    if path.is_file() { return Ok(path); }
  }
  Err(format!("Theme '{name}' was not found"))
}

fn read_theme_value(app: &tauri::AppHandle, name: &str) -> Result<toml::Value, String> {
  let path = find_theme(app, name)?;
  let source = std::fs::read_to_string(&path)
    .map_err(|error| format!("Failed to read theme '{}': {error}", path.display()))?;
  toml::from_str(&source).map_err(|error| format!("Failed to parse theme '{}': {error}", path.display()))
}

fn inheritance_error(error: ThemeInheritanceError<String>) -> String {
  match error {
    ThemeInheritanceError::Theme(error) => error.to_string(),
    ThemeInheritanceError::Source { name, source } => format!("Failed to load inherited theme '{name}': {source}"),
    ThemeInheritanceError::Cycle { name } => format!("Theme inheritance cycle contains '{name}'"),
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
    (0, 0, 0), (128, 0, 0), (0, 128, 0), (128, 128, 0),
    (0, 0, 128), (128, 0, 128), (0, 128, 128), (192, 192, 192),
    (128, 128, 128), (255, 0, 0), (0, 255, 0), (255, 255, 0),
    (0, 0, 255), (255, 0, 255), (0, 255, 255), (255, 255, 255),
  ];
  if index < 16 { return Some(ANSI[index as usize]); }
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
  let saturation = if delta == 0.0 { 0.0 } else { delta / (1.0 - (2.0 * lightness - 1.0).abs()) };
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
  Some(format!("{hue:.0} {:.0}% {:.0}%", saturation * 100.0, lightness * 100.0))
}

fn foreground(theme: &Theme, scopes: &[&str]) -> Option<ThemeColor> {
  theme.style_from_scopes(scopes).foreground
}

fn background(theme: &Theme, scopes: &[&str]) -> Option<ThemeColor> {
  theme.style_from_scopes(scopes).background
}

fn insert(variables: &mut BTreeMap<String, String>, name: &str, color: Option<ThemeColor>) {
  if let Some(value) = color.and_then(hsl) { variables.insert(name.to_string(), value); }
}

fn project_theme(theme: &Theme) -> ResolvedTheme {
  let base_background = background(theme, &["ui.background"]);
  let base_foreground = foreground(theme, &["ui.text"]);
  let card_background = background(theme, &["ui.popup", "ui.menu"]).or(base_background);
  let card_foreground = foreground(theme, &["ui.popup", "ui.menu"]).or(base_foreground);
  let primary = background(theme, &["ui.statusline.normal", "ui.cursor.primary"])
    .or_else(|| foreground(theme, &["info", "ui.cursor.match"]));
  let primary_foreground = foreground(theme, &["ui.statusline.normal", "ui.cursor.primary"])
    .or(base_background);
  let muted = background(theme, &["ui.cursorline", "ui.selection"]).or(card_background);
  let muted_foreground = foreground(theme, &["ui.text.inactive", "ui.virtual", "comment"])
    .or(base_foreground);
  let border = foreground(theme, &["ui.window", "ui.virtual.whitespace"]).or(muted);
  let sidebar_background = background(theme, &["ui.statusline"]).or(base_background);
  let sidebar_foreground = foreground(theme, &["ui.statusline"]).or(base_foreground);
  let mut variables = BTreeMap::new();
  insert(&mut variables, "--background", base_background);
  insert(&mut variables, "--foreground", base_foreground);
  insert(&mut variables, "--card", card_background);
  insert(&mut variables, "--card-foreground", card_foreground);
  insert(&mut variables, "--popover", card_background);
  insert(&mut variables, "--popover-foreground", card_foreground);
  insert(&mut variables, "--primary", primary);
  insert(&mut variables, "--primary-foreground", primary_foreground);
  insert(&mut variables, "--success", foreground(theme, &["hint", "string"]).or(primary).or(base_foreground));
  insert(&mut variables, "--warning", foreground(theme, &["warning", "diagnostic.warning"]).or(primary).or(base_foreground));
  insert(&mut variables, "--destructive", foreground(theme, &["error", "diagnostic.error"]).or(primary).or(base_foreground));
  insert(&mut variables, "--muted", muted);
  insert(&mut variables, "--muted-foreground", muted_foreground);
  insert(&mut variables, "--border", border);
  insert(&mut variables, "--input", border);
  insert(&mut variables, "--ring", primary);
  insert(&mut variables, "--sidebar", sidebar_background);
  insert(&mut variables, "--sidebar-foreground", sidebar_foreground);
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
    insert(&mut variables, &format!("--syntax-{name}"), foreground(theme, scopes).or(base_foreground));
  }
  let dark = base_background
    .and_then(rgb)
    .map(|(red, green, blue)| 0.2126 * f64::from(red) + 0.7152 * f64::from(green) + 0.0722 * f64::from(blue) < 128.0)
    .unwrap_or_else(|| theme.name().to_ascii_lowercase().contains("dark"));
  ResolvedTheme { name: theme.name().to_string(), variables, dark }
}

fn parsed_theme(app: &tauri::AppHandle, name: &str) -> Result<Theme, String> {
  let root = read_theme_value(app, name)?;
  let merged = ux_config::theme::resolve_inheritance(name, &root, |parent| read_theme_value(app, parent))
    .map_err(inheritance_error)?;
  ux_config::theme::parse_theme_value(name, &merged).map_err(crate::commands::command_error)
}

pub fn validate_theme(app: &tauri::AppHandle, name: &str) -> Result<(), String> {
  parsed_theme(app, name).map(|_| ())
}

#[tauri::command]
pub fn resolve_theme(app: tauri::AppHandle, name: String) -> Result<ResolvedTheme, String> {
  let theme = parsed_theme(&app, &name)?;
  Ok(project_theme(&theme))
}
