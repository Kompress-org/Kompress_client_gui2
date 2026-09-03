use anyhow::{Context, Result};
use directories::ProjectDirs;
use std::path::PathBuf;

pub const APP_NAME: &str = "komp_ac_client_gui";

pub fn state_dir() -> Result<PathBuf> {
  let base = dirs::config_dir().or_else(dirs::data_local_dir).context("no config dir")?;
  Ok(base.join(APP_NAME))
}

pub fn ensure_state_dir() -> Result<PathBuf> {
  let dir = state_dir()?;
  std::fs::create_dir_all(&dir)?;
  Ok(dir)
}

pub fn token_file(server_id: &str) -> Result<PathBuf> {
  let valid = server_id.len() == 36 && server_id.bytes().enumerate().all(|(index, byte)| {
    if matches!(index, 8 | 13 | 18 | 23) { byte == b'-' } else { byte.is_ascii_hexdigit() }
  });
  anyhow::ensure!(valid, "invalid server identity");
  Ok(state_dir()?.join("auth").join(format!("{}.json", server_id.to_ascii_lowercase())))
}

pub fn legacy_token_file() -> Result<PathBuf> {
  Ok(state_dir()?.join("auth.token"))
}

pub fn config_file() -> Result<PathBuf> {
  Ok(shared_config_dir()?.join("config.toml"))
}

pub fn shared_config_dir() -> Result<PathBuf> {
  ProjectDirs::from("com", "komp-ac", "komp_ac_client")
    .map(|project| project.config_dir().to_path_buf())
    .context("no shared client config directory")
}
