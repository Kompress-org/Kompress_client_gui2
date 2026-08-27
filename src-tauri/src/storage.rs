use anyhow::{Context, Result};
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
  // reuse komp_ac client config location: XDG_CONFIG_HOME / komp_ac / config.toml fallback
  let cfg = dirs::config_dir().context("no config dir")?;
  Ok(cfg.join("komp_ac").join("config.toml"))
}
