use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub fn get_settings() -> Result<serde_json::Value, String> {
  let path = crate::storage::config_file().map_err(|e| e.to_string())?;
  if !path.exists() {
    return Ok(serde_json::json!({"theme":"ayu_dark","language":"en","icon_style":"symbols","font_family":"","font_size":14,"grpc_endpoint":"http://[::1]:50051"}));
  }
  let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
  // simple: return raw toml text + parsed fallback
  Ok(serde_json::json!({"raw": text}))
}

#[tauri::command]
pub fn save_settings(patch: serde_json::Value) -> Result<serde_json::Value, String> {
  let path = crate::storage::config_file().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
  let mut doc: toml_edit::DocumentMut = if path.exists() {
    std::fs::read_to_string(&path).unwrap_or_default().parse().unwrap_or_default()
  } else { toml_edit::DocumentMut::new() };

  if let Some(obj) = patch.as_object() {
    for (section_dot_key, val) in obj {
      if let Some((section, key)) = section_dot_key.split_once('.') {
        if !doc[section].is_table() { doc[section] = toml_edit::Item::Table(toml_edit::Table::new()); }
        doc[section][key] = match val {
          serde_json::Value::String(s) => toml_edit::value(s.clone()),
          serde_json::Value::Number(n) => toml_edit::value(n.as_i64().unwrap_or(0)),
          serde_json::Value::Bool(b) => toml_edit::value(*b),
          _ => toml_edit::value(val.to_string()),
        };
      }
    }
  }
  std::fs::write(&path, doc.to_string()).map_err(|e| e.to_string())?;
  Ok(serde_json::json!({"saved": true}))
}

#[tauri::command]
pub fn list_themes() -> Result<Vec<String>, String> {
  let mut names = std::collections::BTreeSet::new();
  // bundled themes from komp_ac client runtime if available
  if let Ok(dir) = crate::storage::state_dir().map(|d| d.join("themes")) {
    if let Ok(entries) = std::fs::read_dir(dir) {
      for e in entries.flatten() {
        if e.path().extension().and_then(|x| x.to_str()) == Some("toml") {
          if let Some(stem) = e.path().file_stem().and_then(|s| s.to_str()) { names.insert(stem.to_string()); }
        }
      }
    }
  }
  // helix themes dir
  if let Ok(dir) = std::env::var("XDG_CONFIG_HOME").map(|p| std::path::PathBuf::from(p).join("helix/themes")).or_else(|_| std::env::var("HOME").map(|h| std::path::PathBuf::from(h).join(".config/helix/themes"))) {
    if let Ok(entries) = std::fs::read_dir(dir) {
      for e in entries.flatten() {
        if e.path().extension().and_then(|x| x.to_str()) == Some("toml") {
          if let Some(stem) = e.path().file_stem().and_then(|s| s.to_str()) { names.insert(stem.to_string()); }
        }
      }
    }
  }
  if names.is_empty() { names.insert("ayu_dark".into()); names.insert("ayu_light".into()); }
  Ok(names.into_iter().collect())
}
