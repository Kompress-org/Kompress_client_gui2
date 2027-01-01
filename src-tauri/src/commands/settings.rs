use kompress_app::transport::DEFAULT_GRPC_ENDPOINT;
use kompress_app::gui_keymap::{self, Keymap, Preset};
use serde::Serialize;
use serde_json::Value;
use std::ops::RangeInclusive;
use std::path::Path;
use toml_edit::{DocumentMut, Item};
use tui_pages::keybindings::canvas_profile_from_keymap;
use tui_canvas::{BuiltinCanvasKeybindingPreset, CanvasKeybindingProfile};

use super::{command_error, record_form::RecordForms};

pub(super) const DEFAULT_CONFIG: &str = include_str!("../../../default_config.toml");
const DEFAULT_THEME: &str = "modus_vivendi_deuteranopia";
const DEFAULT_LANGUAGE: &str = "en";
const DEFAULT_FONT_SIZE: i64 = 14;
/// Size of records as a percentage of the rest of the app, from 100 to 200.
const DEFAULT_RECORD_SIZE: i64 = 100;
const DEFAULT_GPU_RENDERER: bool = true;
/// Magnifier zoom as a percentage, from 125 to 400.
const DEFAULT_MAGNIFIER_ZOOM: i64 = 125;
const DEFAULT_MAGNIFIER_FOLLOW_CURSOR: bool = true;
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct SettingsResponse {
    pub colors: ColorsSettings,
    pub gui: GuiSettings,
    pub i18n: I18nSettings,
    pub connection: ConnectionSettings,
    pub keybindings: Keymap,
    pub commands: super::command_line::CommandsReport,
    pub source: &'static str,
    pub config_path: String,
    pub issues: Vec<ConfigIssue>,
}

/// A config.toml setting the app could not use, and what it uses instead.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ConfigIssue {
    /// The setting, e.g. `gui.font_size`; `None` when the whole file is unusable.
    pub path: Option<String>,
    /// The setting as written in config.toml.
    pub value: Option<String>,
    /// Why it was not used, in the same words a refused save reports.
    pub message: String,
    /// What the app uses instead; `None` when nothing replaces it.
    pub fallback: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ColorsSettings {
    pub theme: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct GuiSettings {
    pub font_family: String,
    pub font_size: i64,
    pub record_size: i64,
    pub gpu_renderer: bool,
    pub magnifier_zoom: i64,
    pub magnifier_follow_cursor: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct I18nSettings {
    pub language: String,
    pub date_order: DateOrder,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum DateOrder {
    YearMonthDay,
    DayMonthYear,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ConnectionSettings {
    pub grpc_endpoint: String,
}

fn defaults(source: &'static str) -> SettingsResponse {
    SettingsResponse {
        colors: ColorsSettings {
            theme: DEFAULT_THEME.to_string(),
        },
        gui: GuiSettings {
            font_family: String::new(),
            font_size: DEFAULT_FONT_SIZE,
            record_size: DEFAULT_RECORD_SIZE,
            gpu_renderer: DEFAULT_GPU_RENDERER,
            magnifier_zoom: DEFAULT_MAGNIFIER_ZOOM,
            magnifier_follow_cursor: DEFAULT_MAGNIFIER_FOLLOW_CURSOR,
        },
        i18n: I18nSettings {
            language: DEFAULT_LANGUAGE.to_string(),
            date_order: DateOrder::DayMonthYear,
        },
        connection: ConnectionSettings {
            grpc_endpoint: DEFAULT_GRPC_ENDPOINT.to_string(),
        },
        keybindings: gui_keymap::resolve(DEFAULT_CONFIG, "").expect("valid bundled GUI keymap"),
        commands: super::command_line::commands_report(&DocumentMut::new()),
        source,
        config_path: String::new(),
        issues: Vec::new(),
    }
}

fn find_setting<'a>(
    doc: &'a DocumentMut,
    candidates: &[(&str, &str)],
) -> Option<(&'a Item, String)> {
    for (section, key) in candidates {
        let item = if section.is_empty() {
            doc.get(key)
        } else {
            doc.get(section).and_then(|table| table.get(key))
        };
        if let Some(item) = item {
            let path = if section.is_empty() {
                (*key).to_string()
            } else {
                format!("{section}.{key}")
            };
            return Some((item, path));
        }
    }
    None
}

fn read_string(
    doc: &DocumentMut,
    candidates: &[(&str, &str)],
    fallback: &str,
) -> Result<String, String> {
    let Some((item, path)) = find_setting(doc, candidates) else {
        return Ok(fallback.to_string());
    };
    item.as_str()
        .map(ToOwned::to_owned)
        .ok_or_else(|| format!("Invalid config setting '{path}': expected a string."))
}

fn read_integer(
    doc: &DocumentMut,
    candidates: &[(&str, &str)],
    fallback: i64,
    range: RangeInclusive<i64>,
) -> Result<i64, String> {
    let Some((item, path)) = find_setting(doc, candidates) else {
        return Ok(fallback);
    };
    let value = item
        .as_integer()
        .ok_or_else(|| format!("Invalid config setting '{path}': expected an integer."))?;
    if !range.contains(&value) {
        return Err(format!(
            "Invalid config setting '{path}': expected an integer from {} to {}.",
            range.start(),
            range.end()
        ));
    }
    Ok(value)
}

fn read_boolean(
    doc: &DocumentMut,
    candidates: &[(&str, &str)],
    fallback: bool,
) -> Result<bool, String> {
    let Some((item, path)) = find_setting(doc, candidates) else {
        return Ok(fallback);
    };
    item.as_bool()
        .ok_or_else(|| format!("Invalid config setting '{path}': expected true or false."))
}

fn validate_language(value: String, path: &str) -> Result<String, String> {
    if matches!(value.as_str(), "en" | "sk" | "cs" | "hu") {
        Ok(value)
    } else {
        Err(format!(
            "Invalid config setting '{path}': expected en, sk, cs, or hu."
        ))
    }
}

fn validate_endpoint(value: &str) -> Result<String, String> {
    kompress_app::transport::normalize_endpoint(value)
        .map_err(|error| format!("Invalid config setting 'connection.grpc_endpoint': {error:#}."))
}

/// The setting at `path` as written in config.toml.
fn written(doc: &DocumentMut, path: &str) -> Option<String> {
    let (section, key) = path.split_once('.')?;
    let (item, _) = find_setting(doc, &[(section, key)])?;
    Some(item.to_string().trim().to_string())
}

/// Uses `result`, or reports why it failed and uses `fallback`.
fn checked<T>(
    doc: &DocumentMut,
    issues: &mut Vec<ConfigIssue>,
    path: &str,
    result: Result<T, String>,
    fallback: T,
    shown: &str,
) -> T {
    result.unwrap_or_else(|message| {
        issues.push(ConfigIssue {
            path: Some(path.to_string()),
            value: written(doc, path),
            message,
            fallback: Some(shown.to_string()),
        });
        fallback
    })
}

/// Reads every setting. A bad setting never stops the others: it falls back
/// to its default and is reported in `issues`.
fn settings_from_document(doc: &DocumentMut, source: &'static str) -> SettingsResponse {
    let mut result = defaults(source);
    let mut issues = Vec::new();
    let theme = read_string(doc, &[("colors", "theme")], DEFAULT_THEME).and_then(|theme| {
        if theme.trim().is_empty() {
            Err("Invalid config setting 'colors.theme': theme cannot be empty.".to_string())
        } else {
            Ok(theme)
        }
    });
    result.colors.theme =
        checked(doc, &mut issues, "colors.theme", theme, DEFAULT_THEME.into(), DEFAULT_THEME);
    let font_family = read_string(doc, &[("gui", "font_family")], "");
    result.gui.font_family = checked(doc, &mut issues, "gui.font_family", font_family, String::new(), "");
    let font_size = read_integer(doc, &[("gui", "font_size")], DEFAULT_FONT_SIZE, 10..=24);
    result.gui.font_size = checked(
        doc,
        &mut issues,
        "gui.font_size",
        font_size,
        DEFAULT_FONT_SIZE,
        &DEFAULT_FONT_SIZE.to_string(),
    );
    let record_size = read_integer(doc, &[("gui", "record_size")], DEFAULT_RECORD_SIZE, 100..=200);
    result.gui.record_size = checked(
        doc,
        &mut issues,
        "gui.record_size",
        record_size,
        DEFAULT_RECORD_SIZE,
        &DEFAULT_RECORD_SIZE.to_string(),
    );
    let gpu_renderer = read_boolean(doc, &[("gui", "use_gpu_renderer")], DEFAULT_GPU_RENDERER);
    result.gui.gpu_renderer = checked(
        doc,
        &mut issues,
        "gui.use_gpu_renderer",
        gpu_renderer,
        DEFAULT_GPU_RENDERER,
        &DEFAULT_GPU_RENDERER.to_string(),
    );
    let magnifier_zoom =
        read_integer(doc, &[("gui", "magnifier_zoom")], DEFAULT_MAGNIFIER_ZOOM, 125..=400);
    result.gui.magnifier_zoom = checked(
        doc,
        &mut issues,
        "gui.magnifier_zoom",
        magnifier_zoom,
        DEFAULT_MAGNIFIER_ZOOM,
        &DEFAULT_MAGNIFIER_ZOOM.to_string(),
    );
    let magnifier_follow_cursor = read_boolean(
        doc,
        &[("gui", "magnifier_follow_cursor")],
        DEFAULT_MAGNIFIER_FOLLOW_CURSOR,
    );
    result.gui.magnifier_follow_cursor = checked(
        doc,
        &mut issues,
        "gui.magnifier_follow_cursor",
        magnifier_follow_cursor,
        DEFAULT_MAGNIFIER_FOLLOW_CURSOR,
        &DEFAULT_MAGNIFIER_FOLLOW_CURSOR.to_string(),
    );
    let language = read_string(doc, &[("i18n", "language")], DEFAULT_LANGUAGE)
        .and_then(|language| validate_language(language, "i18n.language"));
    result.i18n.language = checked(
        doc,
        &mut issues,
        "i18n.language",
        language,
        DEFAULT_LANGUAGE.into(),
        DEFAULT_LANGUAGE,
    );
    let date_order = read_string(doc, &[("i18n", "date_order")], "day-month-year").and_then(
        |value| match value.as_str() {
            "year-month-day" => Ok(DateOrder::YearMonthDay),
            "day-month-year" => Ok(DateOrder::DayMonthYear),
            _ => Err(
                "Invalid config setting 'i18n.date_order': expected year-month-day or day-month-year."
                    .into(),
            ),
        },
    );
    result.i18n.date_order = checked(
        doc,
        &mut issues,
        "i18n.date_order",
        date_order,
        DateOrder::DayMonthYear,
        "day-month-year",
    );
    // A bad endpoint has no fallback: connecting to another server instead
    // would be worse than not connecting.
    let endpoint = read_string(doc, &[("connection", "grpc_endpoint")], DEFAULT_GRPC_ENDPOINT);
    result.connection.grpc_endpoint = match endpoint.and_then(|endpoint| validate_endpoint(&endpoint)) {
        Ok(endpoint) => endpoint,
        Err(message) => {
            issues.push(ConfigIssue {
                path: Some("connection.grpc_endpoint".into()),
                value: written(doc, "connection.grpc_endpoint"),
                message,
                fallback: None,
            });
            find_setting(doc, &[("connection", "grpc_endpoint")])
                .and_then(|(item, _)| item.as_str())
                .unwrap_or_default()
                .to_string()
        }
    };
    let mut keymap_doc = doc.clone();
    let preset = doc.get("editor").and_then(|editor| editor.get("keybinding_mode"));
    if preset.is_some_and(|preset| preset.as_str().is_none_or(|preset| preset.parse::<Preset>().is_err())) {
        issues.push(ConfigIssue {
            path: Some("editor.keybinding_mode".into()),
            value: written(doc, "editor.keybinding_mode"),
            message: "Invalid config setting 'editor.keybinding_mode': expected default, vim, helix, emacs, or vscode.".into(),
            fallback: Some("default".into()),
        });
        if let Some(editor) = keymap_doc["editor"].as_table_like_mut() {
            editor.remove("keybinding_mode");
        }
    }
    result.keybindings = match gui_keymap::resolve(DEFAULT_CONFIG, &keymap_doc.to_string()) {
        Ok(keymap) => keymap,
        Err(message) => {
            issues.push(ConfigIssue {
                path: None,
                value: None,
                message,
                fallback: Some("default".into()),
            });
            result.keybindings
        }
    };
    result.commands = super::command_line::commands_report(doc);
    result.issues = issues;
    result
}

fn default_document() -> Result<DocumentMut, String> {
    let mut doc: DocumentMut = DEFAULT_CONFIG
        .parse()
        .map_err(|error| format!("Failed to parse bundled default config.toml: {error}"))?;
    doc.remove("keybindings");
    doc["colors"]["theme"] = toml_edit::value(DEFAULT_THEME);
    doc["editor"]["keybinding_mode"] = toml_edit::value("vscode");
    Ok(doc)
}

/// Loads config.toml. A file that cannot be read or parsed is reported and
/// replaced by the defaults, the same as a missing file.
pub(super) fn load_document()
-> Result<(DocumentMut, &'static str, std::path::PathBuf, Option<ConfigIssue>), String> {
    let path = crate::storage::config_file().map_err(crate::commands::command_error)?;
    if !path.exists() {
        return Ok((default_document()?, "defaults", path, None));
    }
    let doc = std::fs::read_to_string(&path)
        .map_err(|error| format!("Failed to read config.toml: {error}"))
        .and_then(|text| {
            text.parse::<DocumentMut>()
                .map_err(|error| format!("Failed to parse config.toml: {error}"))
        });
    Ok(match doc {
        Ok(doc) => (doc, "config", path, None),
        Err(message) => {
            let issue = ConfigIssue {
                path: None,
                value: None,
                message,
                fallback: Some("defaults".into()),
            };
            (default_document()?, "defaults", path, Some(issue))
        }
    })
}

fn canvas_preset(doc: &DocumentMut) -> BuiltinCanvasKeybindingPreset {
    let preset = doc
        .get("editor")
        .and_then(|editor| editor.get("keybinding_mode"))
        .and_then(Item::as_str)
        .and_then(|preset| preset.parse().ok())
        .unwrap_or(Preset::Default);
    match preset {
        Preset::Default | Preset::Vim => BuiltinCanvasKeybindingPreset::Vim,
        Preset::Helix => BuiltinCanvasKeybindingPreset::Helix,
        Preset::Emacs => BuiltinCanvasKeybindingPreset::Emacs,
        Preset::Vscode => BuiltinCanvasKeybindingPreset::Vscode,
    }
}

fn record_form_profile(
    doc: &DocumentMut,
    preset: BuiltinCanvasKeybindingPreset,
) -> Result<CanvasKeybindingProfile, String> {
    let parsed = kompress_app::keybindings::parse_config(&doc.to_string()).map_err(command_error)?;
    if !parsed.issues.is_empty() {
        let issues = parsed.issues.iter().map(ToString::to_string).collect::<Vec<_>>();
        return Err(command_error(issues.join("; ")));
    }
    canvas_profile_from_keymap(&parsed.document, preset).map_err(command_error)
}

pub(super) fn load_record_form_profile() -> Result<CanvasKeybindingProfile, String> {
    let (doc, _, _, _) = load_document()?;
    let preset = canvas_preset(&doc);
    Ok(record_form_profile(&doc, preset).unwrap_or_else(|_| preset.profile()))
}

pub(super) fn load_date_order() -> Result<DateOrder, String> {
    let (doc, source, _, _) = load_document()?;
    Ok(settings_from_document(&doc, source).i18n.date_order)
}

#[tauri::command]
pub fn get_settings(
    app: tauri::AppHandle,
    forms: tauri::State<'_, RecordForms>,
    guide: tauri::State<'_, super::ui_guide::GuiGuideState>,
) -> Result<SettingsResponse, String> {
    let (doc, source, path, unreadable) = load_document()?;
    let mut settings = settings_from_document(&doc, source);
    settings.config_path = path.display().to_string();
    if let Err(message) = super::ux::validate_theme(&app, &settings.colors.theme) {
        settings.issues.push(ConfigIssue {
            path: Some("colors.theme".into()),
            value: written(&doc, "colors.theme"),
            message,
            fallback: Some(DEFAULT_THEME.into()),
        });
        settings.colors.theme = DEFAULT_THEME.into();
    }
    if let Some(issue) = unreadable {
        settings.issues.insert(0, issue);
    }
    let preset = canvas_preset(&doc);
    let profile = record_form_profile(&doc, preset).unwrap_or_else(|message| {
        settings.issues.push(ConfigIssue {
            path: Some("keybindings".into()),
            value: None,
            message,
            fallback: Some(preset.to_string()),
        });
        preset.profile()
    });
    forms.set_profile(profile)?;
    guide.reload_from_toml(&doc.to_string());
    Ok(settings)
}

fn invalid_patch_type(key: &str, expected: &str) -> String {
    format!("Invalid settings patch '{key}': expected {expected}.")
}

fn validate_patch_string(key: &str, value: &Value) -> Result<Item, String> {
    value
        .as_str()
        .map(|value| toml_edit::value(value.to_string()))
        .ok_or_else(|| invalid_patch_type(key, "a string"))
}

fn validate_settings_patch(patch: &Value) -> Result<Vec<(String, String, Item)>, String> {
    let Some(object) = patch.as_object() else {
        return Err("Settings patch must be an object.".into());
    };
    let mut changes = Vec::with_capacity(object.len());

    for (key, value) in object {
        let Some((section, name)) = key.split_once('.') else {
            return Err(format!("Unsupported settings key '{key}'."));
        };
        let item = match key.as_str() {
            "colors.theme" => {
                let item = validate_patch_string(key, value)?;
                if value.as_str().is_some_and(|value| value.trim().is_empty()) {
                    return Err(invalid_patch_type(key, "a non-empty string"));
                }
                item
            }
            "editor.keybinding_mode" => {
                let item = validate_patch_string(key, value)?;
                value.as_str().unwrap_or_default().parse::<Preset>()
                    .map_err(|error| format!("Invalid settings patch '{key}': {error}"))?;
                item
            }
            "gui.font_family" => validate_patch_string(key, value)?,
            "gui.font_size" => {
                let number = value
                    .as_i64()
                    .ok_or_else(|| invalid_patch_type(key, "an integer from 10 to 24"))?;
                if !(10..=24).contains(&number) {
                    return Err(invalid_patch_type(key, "an integer from 10 to 24"));
                }
                toml_edit::value(number)
            }
            "gui.record_size" => {
                let number = value
                    .as_i64()
                    .ok_or_else(|| invalid_patch_type(key, "an integer from 100 to 200"))?;
                if !(100..=200).contains(&number) {
                    return Err(invalid_patch_type(key, "an integer from 100 to 200"));
                }
                toml_edit::value(number)
            }
            "gui.use_gpu_renderer" | "gui.magnifier_follow_cursor" => {
                let enabled = value
                    .as_bool()
                    .ok_or_else(|| invalid_patch_type(key, "true or false"))?;
                toml_edit::value(enabled)
            }
            "gui.magnifier_zoom" => {
                let number = value
                    .as_i64()
                    .ok_or_else(|| invalid_patch_type(key, "an integer from 125 to 400"))?;
                if !(125..=400).contains(&number) {
                    return Err(invalid_patch_type(key, "an integer from 125 to 400"));
                }
                toml_edit::value(number)
            }
            "i18n.language" => {
                let item = validate_patch_string(key, value)?;
                let language = value.as_str().unwrap_or_default();
                if !matches!(language, "en" | "sk" | "cs" | "hu") {
                    return Err(format!(
                        "Invalid settings patch '{key}': expected en, sk, cs, or hu."
                    ));
                }
                item
            }
            "connection.grpc_endpoint" => {
                let endpoint = value
                    .as_str()
                    .ok_or_else(|| invalid_patch_type(key, "a valid HTTP or HTTPS endpoint"))?;
                toml_edit::value(validate_endpoint(endpoint)?)
            }
            _ => return Err(format!("Unsupported settings key '{key}'.")),
        };
        changes.push((section.to_string(), name.to_string(), item));
    }
    Ok(changes)
}

fn apply_settings_patch(doc: &mut DocumentMut, patch: &Value) -> Result<(), String> {
    let changes = validate_settings_patch(patch)?;
    for (section, key, item) in changes {
        let section_item = doc
            .as_table_mut()
            .entry(&section)
            .or_insert_with(|| Item::Table(toml_edit::Table::new()));
        if !section_item.is_table() {
            *section_item = Item::Table(toml_edit::Table::new());
        }
        let table = section_item
            .as_table_mut()
            .ok_or_else(|| format!("Failed to initialize settings section '{section}' as a table"))?;
        table[&key] = item;
    }
    Ok(())
}

// The UI translates the errors of both by their text.
pub(super) fn write_document(path: &Path, doc: &DocumentMut) -> Result<(), String> {
    common::atomic_file::write(path, doc.to_string().as_bytes())
        .map_err(|error| format!("Failed to write config.toml: {error}"))
}

fn write_navigation(path: &Path, doc: &DocumentMut) -> Result<(), String> {
    common::atomic_file::write_through_link(path, doc.to_string().as_bytes())
        .map_err(|error| format!("Failed to write form_navigation.toml: {error}"))
}

#[tauri::command]
pub fn save_settings(
    app: tauri::AppHandle,
    patch: Value,
    forms: tauri::State<'_, RecordForms>,
    guide: tauri::State<'_, super::ui_guide::GuiGuideState>,
) -> Result<serde_json::Value, String> {
    let path = crate::storage::config_file().map_err(crate::commands::command_error)?;
    let mut doc: DocumentMut = if path.exists() {
        let text = std::fs::read_to_string(&path)
            .map_err(|error| format!("Failed to read config.toml: {error}"))?;
        text.parse()
            .map_err(|error| format!("Failed to parse config.toml: {error}"))?
    } else {
        default_document()?
    };

    apply_settings_patch(&mut doc, &patch)?;
    // An otherwise valid TOML file can still contain a malformed supported
    // value. Refuse to rewrite it until the complete resulting settings view is
    // valid; this keeps a partial repair from hiding another broken setting.
    let settings = settings_from_document(&doc, "config");
    if let Some(issue) = settings.issues.first() {
        return Err(issue.message.clone());
    }
    let profile = record_form_profile(&doc, canvas_preset(&doc))?;
    super::ux::validate_theme(&app, &settings.colors.theme)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create config directory: {error}"))?;
    }
    write_document(&path, &doc)?;
    forms.set_profile(profile)?;
    guide.reload_from_toml(&doc.to_string());
    Ok(serde_json::json!({"saved": true}))
}

#[tauri::command]
pub fn list_themes(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    Ok(super::ux::theme_names(&app))
}

pub(crate) fn form_navigation_file() -> Result<std::path::PathBuf, String> {
    crate::storage::shared_config_dir()
        .map(|directory| directory.join("form_navigation.toml"))
        .map_err(crate::commands::command_error)
}

fn valid_navigation_mode(value: &str) -> bool {
    kompress_app::navigation::UnfilteredNavigationMode::parse(value).is_some()
}

#[tauri::command]
pub fn get_record_navigation(table_path: String) -> Result<serde_json::Value, String> {
    let path = form_navigation_file()?;
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    let doc: DocumentMut = text
        .parse()
        .map_err(|error| format!("Invalid form_navigation.toml: {error}"))?;
    let global = doc
        .get("unfiltered_navigation")
        .and_then(|item| item.as_str())
        .filter(|value| valid_navigation_mode(value))
        .unwrap_or("id");
    let table_override = doc
        .get("tables")
        .and_then(|tables| tables.get(&table_path))
        .and_then(|table| table.get("unfiltered_navigation"))
        .and_then(|item| item.as_str())
        .filter(|value| valid_navigation_mode(value));
    Ok(serde_json::json!({
      "global": global,
      "table_override": table_override,
      "effective": table_override.unwrap_or(global),
    }))
}

pub(crate) fn effective_record_navigation(table_path: &str) -> Result<String, String> {
    let config = get_record_navigation(table_path.to_owned())?;
    config
        .get("effective")
        .and_then(serde_json::Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| "Record navigation mode is unavailable".into())
}

#[tauri::command]
pub fn set_record_navigation(
    table_path: String,
    mode: String,
) -> Result<serde_json::Value, String> {
    if table_path.trim().is_empty() {
        return Err("Select a table first".into());
    }
    if !matches!(mode.as_str(), "inherit" | "id" | "position") {
        return Err("Navigation mode must be inherit, id, or position".into());
    }
    let path = form_navigation_file()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create config directory: {error}"))?;
    }
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    let mut doc: DocumentMut = text
        .parse()
        .map_err(|error| format!("Invalid form_navigation.toml: {error}"))?;
    if doc.get("unfiltered_navigation").is_none() {
        doc["unfiltered_navigation"] = toml_edit::value("id");
    }

    if mode == "inherit" {
        if let Some(table) = doc
            .get_mut("tables")
            .and_then(|tables| tables.get_mut(&table_path))
            .and_then(|item| item.as_table_mut())
        {
            table.remove("unfiltered_navigation");
            if table.is_empty() {
                if let Some(tables) = doc.get_mut("tables").and_then(|item| item.as_table_mut()) {
                    tables.remove(&table_path);
                }
            }
        }
    } else {
        if doc.get("tables").is_none() {
            doc["tables"] = Item::Table(toml_edit::Table::new());
        }
        if doc["tables"].get(&table_path).is_none() {
            doc["tables"][&table_path] = Item::Table(toml_edit::Table::new());
        }
        doc["tables"][&table_path]["unfiltered_navigation"] = toml_edit::value(mode);
    }
    write_navigation(&path, &doc)?;
    get_record_navigation(table_path)
}

#[tauri::command]
pub fn set_default_record_navigation(mode: String) -> Result<serde_json::Value, String> {
    if !valid_navigation_mode(&mode) {
        return Err("Navigation mode must be id or position".into());
    }
    let path = form_navigation_file()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create config directory: {error}"))?;
    }
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    let mut doc: DocumentMut = text
        .parse()
        .map_err(|error| format!("Invalid form_navigation.toml: {error}"))?;
    doc["unfiltered_navigation"] = toml_edit::value(mode);
    write_navigation(&path, &doc)?;
    Ok(serde_json::json!({ "saved": true }))
}

#[cfg(test)]
mod tests {
    use super::{
        DEFAULT_GRPC_ENDPOINT, DEFAULT_LANGUAGE, apply_settings_patch, defaults,
        settings_from_document,
    };
    use serde_json::json;
    use toml_edit::DocumentMut;

    #[test]
    fn a_failed_write_names_the_file_in_the_text_the_ui_translates() {
        let missing = std::env::temp_dir().join(format!("kompress-{}", uuid::Uuid::new_v4()));
        let doc = DocumentMut::new();
        let error = super::write_document(&missing.join("config.toml"), &doc).unwrap_err();
        assert!(error.starts_with("Failed to write config.toml: "), "{error}");
        let error = super::write_navigation(&missing.join("form_navigation.toml"), &doc).unwrap_err();
        assert!(error.starts_with("Failed to write form_navigation.toml: "), "{error}");
    }

    #[cfg(unix)]
    #[test]
    fn a_linked_config_is_replaced_and_linked_navigation_is_saved_through_its_link() {
        let directory = std::env::temp_dir().join(format!("kompress-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&directory).unwrap();
        let target = directory.join("elsewhere.toml");
        std::fs::write(&target, "old = true\n").unwrap();
        let config = directory.join("config.toml");
        let navigation = directory.join("form_navigation.toml");
        std::os::unix::fs::symlink(&target, &config).unwrap();
        std::os::unix::fs::symlink(&target, &navigation).unwrap();
        let doc: DocumentMut = "new = true\n".parse().unwrap();

        super::write_document(&config, &doc).unwrap();
        assert!(!config.is_symlink());
        assert_eq!(std::fs::read_to_string(&config).unwrap(), "new = true\n");
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "old = true\n");

        super::write_navigation(&navigation, &doc).unwrap();
        assert!(navigation.is_symlink());
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "new = true\n");
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn hungarian_language_survives_settings_save_and_reload() {
        let mut doc = DocumentMut::new();
        apply_settings_patch(&mut doc, &json!({"i18n.language": "hu"})).unwrap();
        let reloaded: DocumentMut = doc.to_string().parse().unwrap();
        let settings = settings_from_document(&reloaded, "config");
        assert_eq!(settings.i18n.language, "hu");
        assert_eq!(
            serde_json::to_value(&settings).unwrap()["i18n"]["language"],
            "hu"
        );
    }

    #[test]
    fn date_order_is_typed_and_invalid_configuration_is_rejected() {
        for (value, expected) in [
            ("day-month-year", super::DateOrder::DayMonthYear),
            ("year-month-day", super::DateOrder::YearMonthDay),
        ] {
            let doc: DocumentMut = format!("[i18n]\ndate_order = \"{value}\"\n")
                .parse()
                .unwrap();
            let result = settings_from_document(&doc, "config");
            assert_eq!(result.i18n.date_order, expected);
            assert_eq!(
                serde_json::to_value(&result).unwrap()["i18n"]["date_order"],
                value
            );
        }
        for value in ["\"month-day-year\"", "1", "true"] {
            let doc: DocumentMut = format!("[i18n]\ndate_order = {value}\n").parse().unwrap();
            let result = settings_from_document(&doc, "config");
            assert_eq!(result.i18n.date_order, super::DateOrder::DayMonthYear);
            assert_eq!(result.issues.len(), 1);
            assert_eq!(result.issues[0].path.as_deref(), Some("i18n.date_order"));
            assert_eq!(result.issues[0].value.as_deref(), Some(value));
        }
    }

    #[test]
    fn bundled_defaults_use_accessible_gui_theme() {
        let doc = super::default_document().unwrap();
        assert!(doc.get("keybindings").is_none());
        let settings = settings_from_document(&doc, "defaults");
        let mut saved_defaults: DocumentMut = doc.to_string().parse().unwrap();
        apply_settings_patch(&mut saved_defaults, &json!({"editor.keybinding_mode": "emacs"})).unwrap();
        assert_eq!(settings_from_document(&saved_defaults, "config").keybindings,
            super::gui_keymap::resolve(super::DEFAULT_CONFIG, "[editor]\nkeybinding_mode = 'emacs'").unwrap());
        assert_eq!(settings.colors.theme, "modus_vivendi_deuteranopia");

        let saved: DocumentMut = "[colors]\ntheme = \"acme\"\n".parse().unwrap();
        assert_eq!(
            settings_from_document(&saved, "config")
                .colors
                .theme,
            "acme"
        );
    }

    #[test]
    fn missing_values_use_typed_defaults() {
        let doc = DocumentMut::new();
        let result = settings_from_document(&doc, "config");

        assert_eq!(result, defaults("config"));
    }

    #[test]
    fn only_nested_settings_are_used() {
        let doc: DocumentMut = r#"
theme = "ignored-theme"
font_family = "serif"
font_size = 18
use_gpu_renderer = false
language = "sk"
grpc_endpoint = "https://ignored.example.test:50051"

[colors]
theme = "nested-theme"

[gui]
font_size = 16
use_gpu_renderer = true
"#
        .parse()
        .unwrap();

        let result = settings_from_document(&doc, "config");
        assert_eq!(result.colors.theme, "nested-theme");
        assert_eq!(result.gui.font_family, "");
        assert_eq!(result.gui.font_size, 16);
        assert!(result.gui.gpu_renderer);
        assert_eq!(result.i18n.language, DEFAULT_LANGUAGE);
        assert_eq!(result.connection.grpc_endpoint, DEFAULT_GRPC_ENDPOINT);
    }

    #[test]
    fn bad_settings_fall_back_and_the_rest_still_loads() {
        let doc: DocumentMut = r#"
[gui]
font_size = 99
font_family = "serif"

[i18n]
language = "de"

[editor]
keybinding_mode = "vimm"

[connection]
grpc_endpoint = "ftp://example.test"
"#
        .parse()
        .unwrap();
        let result = settings_from_document(&doc, "config");
        assert_eq!(result.gui.font_size, super::DEFAULT_FONT_SIZE);
        assert_eq!(result.gui.font_family, "serif");
        assert_eq!(result.i18n.language, super::DEFAULT_LANGUAGE);
        assert_eq!(result.keybindings.preset, super::Preset::Default);
        assert_eq!(result.connection.grpc_endpoint, "ftp://example.test");
        let issues: Vec<_> = result
            .issues
            .iter()
            .map(|issue| {
                (
                    issue.path.as_deref().unwrap(),
                    issue.value.as_deref().unwrap(),
                    issue.fallback.as_deref(),
                )
            })
            .collect();
        assert_eq!(
            issues,
            vec![
                ("gui.font_size", "99", Some("14")),
                ("i18n.language", "\"de\"", Some("en")),
                ("connection.grpc_endpoint", "\"ftp://example.test\"", None),
                ("editor.keybinding_mode", "\"vimm\"", Some("default")),
            ]
        );
    }

    #[test]
    fn malformed_toml_is_rejected() {
        let error = "[gui\nfont_size = 14"
            .parse::<DocumentMut>()
            .unwrap_err()
            .to_string();
        assert!(error.contains("invalid") || error.contains("expected"));
    }

    #[test]
    fn invalid_patch_does_not_mutate_the_document() {
        let mut doc: DocumentMut = "[gui]\nfont_size = 14\n".parse().unwrap();
        let before = doc.to_string();

        let error = apply_settings_patch(&mut doc, &json!({"gui.font_size": "large"})).unwrap_err();

        assert!(error.contains("gui.font_size"));
        assert_eq!(doc.to_string(), before);
    }

    #[test]
    fn supported_patch_preserves_unrelated_config_and_comments() {
        let mut doc: DocumentMut = "# keep this comment\n[storage]\noutput_dir = \"exports\"\n"
            .parse()
            .unwrap();

        apply_settings_patch(
            &mut doc,
            &json!({
              "colors.theme": "ayu_light",
              "gui.font_size": 16,
              "connection.grpc_endpoint": "http://127.0.0.1:50051",
            }),
        )
        .unwrap();

        let rendered = doc.to_string();
        assert!(rendered.contains("# keep this comment"));
        assert!(rendered.contains("output_dir = \"exports\""));
        assert!(rendered.contains("theme = \"ayu_light\""));
        assert!(rendered.contains("font_size = 16"));
        assert!(rendered.contains("grpc_endpoint = \"http://127.0.0.1:50051\""));
    }

    #[test]
    fn editor_preset_patch_creates_section_and_rejects_unknown_modes() {
        let mut doc = DocumentMut::new();
        apply_settings_patch(&mut doc, &json!({"editor.keybinding_mode": "emacs"})).unwrap();
        let reloaded: DocumentMut = doc.to_string().parse().unwrap();
        assert_eq!(reloaded["editor"]["keybinding_mode"].as_str(), Some("emacs"));
        assert_eq!(
            settings_from_document(&reloaded, "config").keybindings.preset,
            super::Preset::Emacs
        );
        let before = doc.to_string();
        assert!(apply_settings_patch(&mut doc, &json!({"editor.keybinding_mode": "unknown"})).is_err());
        assert_eq!(doc.to_string(), before);
    }

    #[test]
    fn renderer_patch_requires_the_shared_client_key() {
        let mut doc: DocumentMut = "[gui]\nuse_gpu_renderer = true\n".parse().unwrap();

        assert!(apply_settings_patch(&mut doc, &json!({"gui.gpu_renderer": false})).is_err());
        assert_eq!(doc["gui"]["use_gpu_renderer"].as_bool(), Some(true));
        apply_settings_patch(&mut doc, &json!({"gui.use_gpu_renderer": false})).unwrap();
        assert_eq!(doc["gui"]["use_gpu_renderer"].as_bool(), Some(false));
    }

    #[test]
    fn magnifier_settings_round_trip_and_reject_out_of_range_values() {
        let mut doc = DocumentMut::new();
        apply_settings_patch(
            &mut doc,
            &json!({"gui.magnifier_zoom": 300, "gui.magnifier_follow_cursor": false}),
        )
        .unwrap();
        let reloaded: DocumentMut = doc.to_string().parse().unwrap();
        let result = settings_from_document(&reloaded, "config");
        assert_eq!(result.gui.magnifier_zoom, 300);
        assert!(!result.gui.magnifier_follow_cursor);
        assert!(result.issues.is_empty());

        let before = doc.to_string();
        assert!(apply_settings_patch(&mut doc, &json!({"gui.magnifier_zoom": 100})).is_err());
        assert!(apply_settings_patch(&mut doc, &json!({"gui.magnifier_zoom": 2.5})).is_err());
        assert!(apply_settings_patch(&mut doc, &json!({"gui.magnifier_follow_cursor": "yes"})).is_err());
        assert_eq!(doc.to_string(), before);

        let doc: DocumentMut = "[gui]\nmagnifier_zoom = 500\n".parse().unwrap();
        let result = settings_from_document(&doc, "config");
        assert_eq!(result.gui.magnifier_zoom, super::DEFAULT_MAGNIFIER_ZOOM);
        assert_eq!(result.issues[0].path.as_deref(), Some("gui.magnifier_zoom"));
        assert!(result.issues[0].message.contains("from 125 to 400"));
    }

    #[test]
    fn record_size_round_trips_apart_from_the_font_size() {
        let mut doc = DocumentMut::new();
        assert_eq!(settings_from_document(&doc, "config").gui.record_size, super::DEFAULT_RECORD_SIZE);
        apply_settings_patch(&mut doc, &json!({"gui.record_size": 150})).unwrap();
        let reloaded: DocumentMut = doc.to_string().parse().unwrap();
        let result = settings_from_document(&reloaded, "config");
        assert_eq!(result.gui.record_size, 150);
        assert_eq!(result.gui.font_size, super::DEFAULT_FONT_SIZE);
        assert!(result.issues.is_empty());

        assert!(apply_settings_patch(&mut doc, &json!({"gui.record_size": 90})).is_err());
        assert!(apply_settings_patch(&mut doc, &json!({"gui.record_size": 210})).is_err());

        let doc: DocumentMut = "[gui]\nrecord_size = 300\n".parse().unwrap();
        let result = settings_from_document(&doc, "config");
        assert_eq!(result.gui.record_size, super::DEFAULT_RECORD_SIZE);
        assert_eq!(result.issues[0].path.as_deref(), Some("gui.record_size"));
    }

    #[test]
    fn unsupported_keys_and_values_are_rejected() {
        let mut doc = DocumentMut::new();
        assert!(apply_settings_patch(&mut doc, &json!({"gui.unknown": true})).is_err());
        assert!(apply_settings_patch(&mut doc, &json!({"i18n.language": "de"})).is_err());
        assert!(
            apply_settings_patch(
                &mut doc,
                &json!({"connection.grpc_endpoint": "ftp://example.test"})
            )
            .is_err()
        );
    }
}
