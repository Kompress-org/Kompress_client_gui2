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

pub fn token_file() -> Result<PathBuf> {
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
