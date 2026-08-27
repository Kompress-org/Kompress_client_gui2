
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

  apply_settings_patch(&mut doc, &patch);
  std::fs::write(&path, doc.to_string()).map_err(|e| e.to_string())?;
  Ok(serde_json::json!({"saved": true}))
}

fn apply_settings_patch(doc: &mut toml_edit::DocumentMut, patch: &serde_json::Value) {
  let Some(obj) = patch.as_object() else { return };

  for (section_dot_key, val) in obj {
    let Some((section, key)) = section_dot_key.split_once('.') else { continue };

    // Reading through `doc[section]` panics when a setting section has not been
    // written yet. This is common for a fresh config (for example `colors.theme`),
    // and a panic here crosses Tauri's URI-scheme callback where it cannot unwind.
    let section_item = doc
      .as_table_mut()
      .entry(section)
      .or_insert_with(|| toml_edit::Item::Table(toml_edit::Table::new()));
    if !section_item.is_table() {
      *section_item = toml_edit::Item::Table(toml_edit::Table::new());
    }

    let item = match val {
      serde_json::Value::String(s) => toml_edit::value(s.clone()),
      serde_json::Value::Number(n) => toml_edit::value(n.as_i64().unwrap_or(0)),
      serde_json::Value::Bool(b) => toml_edit::value(*b),
      _ => toml_edit::value(val.to_string()),
    };
    section_item.as_table_mut().expect("section was initialized as a table")[key] = item;
  }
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

#[cfg(test)]
mod tests {
  use super::apply_settings_patch;

  #[test]
  fn settings_patch_creates_a_missing_section() {
    let mut doc = toml_edit::DocumentMut::new();

    apply_settings_patch(&mut doc, &serde_json::json!({"colors.theme": "ayu_light"}));

    assert_eq!(doc["colors"]["theme"].as_str(), Some("ayu_light"));
  }

  #[test]
  fn settings_patch_replaces_a_non_table_section() {
    let mut doc: toml_edit::DocumentMut = "colors = \"legacy\"".parse().unwrap();

    apply_settings_patch(&mut doc, &serde_json::json!({"colors.theme": "ayu_dark"}));

    assert_eq!(doc["colors"]["theme"].as_str(), Some("ayu_dark"));
  }
}
