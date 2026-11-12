use komp_app::transport::DEFAULT_GRPC_ENDPOINT;
use komp_app::gui_keymap::{self, Keymap, Preset};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use toml_edit::{DocumentMut, Item};

pub(super) const DEFAULT_CONFIG: &str = include_str!("../../../default_config.toml");
const DEFAULT_THEME: &str = "modus_vivendi_deuteranopia";
const DEFAULT_LANGUAGE: &str = "en";
const DEFAULT_FONT_SIZE: i64 = 14;
const DEFAULT_GPU_RENDERER: bool = true;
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
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ColorsSettings {
    pub theme: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct GuiSettings {
    pub font_family: String,
    pub font_size: i64,
    pub gpu_renderer: bool,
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
            gpu_renderer: DEFAULT_GPU_RENDERER,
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
) -> Result<i64, String> {
    let Some((item, path)) = find_setting(doc, candidates) else {
        return Ok(fallback);
    };
    let value = item
        .as_integer()
        .ok_or_else(|| format!("Invalid config setting '{path}': expected an integer."))?;
    if !(10..=24).contains(&value) {
        return Err(format!(
            "Invalid config setting '{path}': expected an integer from 10 to 24."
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
    komp_app::transport::normalize_endpoint(value)
        .map_err(|error| format!("Invalid config setting 'connection.grpc_endpoint': {error:#}."))
}

fn settings_from_document(
    doc: &DocumentMut,
    source: &'static str,
) -> Result<SettingsResponse, String> {
    let mut result = defaults(source);
    result.colors.theme = read_string(doc, &[("colors", "theme")], DEFAULT_THEME)?;
    if result.colors.theme.trim().is_empty() {
        return Err("Invalid config setting 'colors.theme': theme cannot be empty.".into());
    }
    result.gui.font_family = read_string(doc, &[("gui", "font_family")], "")?;
    result.gui.font_size = read_integer(doc, &[("gui", "font_size")], DEFAULT_FONT_SIZE)?;
    result.gui.gpu_renderer =
        read_boolean(doc, &[("gui", "use_gpu_renderer")], DEFAULT_GPU_RENDERER)?;
    let language = read_string(doc, &[("i18n", "language")], DEFAULT_LANGUAGE)?;
    result.i18n.language = validate_language(language, "i18n.language")?;
    result.i18n.date_order = match read_string(doc, &[("i18n", "date_order")], "day-month-year")?
        .as_str()
    {
        "year-month-day" => DateOrder::YearMonthDay,
        "day-month-year" => DateOrder::DayMonthYear,
        _ => return Err(
            "Invalid config setting 'i18n.date_order': expected year-month-day or day-month-year."
                .into(),
        ),
    };
    let endpoint = read_string(
        doc,
        &[("connection", "grpc_endpoint")],
        DEFAULT_GRPC_ENDPOINT,
    )?;
    result.connection.grpc_endpoint = validate_endpoint(&endpoint)?;
    result.keybindings = gui_keymap::resolve(DEFAULT_CONFIG, &doc.to_string())?;
    result.commands = super::command_line::commands_report(doc);
    Ok(result)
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

pub(super) fn load_document() -> Result<(DocumentMut, &'static str, std::path::PathBuf), String> {
    let path = crate::storage::config_file().map_err(crate::commands::command_error)?;
    let (doc, source) = if path.exists() {
        let text = std::fs::read_to_string(&path)
            .map_err(|error| format!("Failed to read config.toml: {error}"))?;
        let doc = text
            .parse()
            .map_err(|error| format!("Failed to parse config.toml: {error}"))?;
        (doc, "config")
    } else {
        (default_document()?, "defaults")
    };
    Ok((doc, source, path))
}

#[tauri::command]
pub fn get_settings(app: tauri::AppHandle) -> Result<SettingsResponse, String> {
    let (doc, source, path) = load_document()?;
    let mut settings = settings_from_document(&doc, source)?;
    settings.config_path = path.display().to_string();
    super::ux::validate_theme(&app, &settings.colors.theme)?;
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
            "gui.use_gpu_renderer" => {
                let enabled = value
                    .as_bool()
                    .ok_or_else(|| invalid_patch_type(key, "true or false"))?;
                toml_edit::value(enabled)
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

fn write_document(path: &Path, doc: &DocumentMut) -> Result<(), String> {
    let temporary = path.with_file_name(format!(
        "{}.tmp-{}",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("config.toml"),
        std::process::id()
    ));
    std::fs::write(&temporary, doc.to_string())
        .map_err(|error| format!("Failed to write config.toml: {error}"))?;
    if let Err(error) = std::fs::rename(&temporary, path) {
        let _ = std::fs::remove_file(&temporary);
        return Err(format!("Failed to replace config.toml: {error}"));
    }
    Ok(())
}

#[tauri::command]
pub fn save_settings(app: tauri::AppHandle, patch: Value) -> Result<serde_json::Value, String> {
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
    let settings = settings_from_document(&doc, "config")?;
    super::ux::validate_theme(&app, &settings.colors.theme)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create config directory: {error}"))?;
    }
    write_document(&path, &doc)?;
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
    komp_app::navigation::UnfilteredNavigationMode::parse(value).is_some()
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
    std::fs::write(&path, doc.to_string())
        .map_err(|error| format!("Failed to write form_navigation.toml: {error}"))?;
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
    std::fs::write(&path, doc.to_string())
        .map_err(|error| format!("Failed to write form_navigation.toml: {error}"))?;
    Ok(serde_json::json!({ "saved": true }))
}

#[cfg(test)]
mod tests {
    use super::{apply_settings_patch, defaults, settings_from_document};
    use serde_json::json;
    use toml_edit::DocumentMut;

    #[test]
    fn hungarian_language_survives_settings_save_and_reload() {
        let mut doc = DocumentMut::new();
        apply_settings_patch(&mut doc, &json!({"i18n.language": "hu"})).unwrap();
        let reloaded: DocumentMut = doc.to_string().parse().unwrap();
        let settings = settings_from_document(&reloaded, "config").unwrap();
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
            let result = settings_from_document(&doc, "config").unwrap();
            assert_eq!(result.i18n.date_order, expected);
            assert_eq!(
                serde_json::to_value(&result).unwrap()["i18n"]["date_order"],
                value
            );
        }
        for value in ["\"month-day-year\"", "1", "true"] {
            let doc: DocumentMut = format!("[i18n]\ndate_order = {value}\n").parse().unwrap();
            assert!(
                settings_from_document(&doc, "config")
                    .unwrap_err()
                    .contains("i18n.date_order")
            );
        }
    }

    #[test]
    fn bundled_defaults_use_accessible_gui_theme() {
        let doc = super::default_document().unwrap();
        assert!(doc.get("keybindings").is_none());
        let settings = settings_from_document(&doc, "defaults").unwrap();
        let mut saved_defaults: DocumentMut = doc.to_string().parse().unwrap();
        apply_settings_patch(&mut saved_defaults, &json!({"editor.keybinding_mode": "emacs"})).unwrap();
        assert_eq!(settings_from_document(&saved_defaults, "config").unwrap().keybindings,
            super::gui_keymap::resolve(super::DEFAULT_CONFIG, "[editor]\nkeybinding_mode = 'emacs'").unwrap());
        assert_eq!(settings.colors.theme, "modus_vivendi_deuteranopia");

        let saved: DocumentMut = "[colors]\ntheme = \"acme\"\n".parse().unwrap();
        assert_eq!(
            settings_from_document(&saved, "config")
                .unwrap()
                .colors
                .theme,
            "acme"
        );
    }

    #[test]
    fn missing_values_use_typed_defaults() {
        let doc = DocumentMut::new();
        let result = settings_from_document(&doc, "config").unwrap();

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

        let result = settings_from_document(&doc, "config").unwrap();
        assert_eq!(result.colors.theme, "nested-theme");
        assert_eq!(result.gui.font_family, "");
        assert_eq!(result.gui.font_size, 16);
        assert!(result.gui.gpu_renderer);
        assert_eq!(result.i18n.language, DEFAULT_LANGUAGE);
        assert_eq!(result.connection.grpc_endpoint, DEFAULT_GRPC_ENDPOINT);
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
            settings_from_document(&reloaded, "config").unwrap().keybindings.preset,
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
