use anyhow::{Context, Result};
use std::path::PathBuf;
use std::sync::OnceLock;
use tauri::Manager;

pub const APP_NAME: &str = "kompress_client_gui";
const SHARED_APP_NAME: &str = "kompress_client";

static APP_CONFIG_DIR: OnceLock<PathBuf> = OnceLock::new();

pub fn init(app: &tauri::AppHandle) -> Result<()> {
    let dir = app
        .path()
        .app_config_dir()
        .or_else(|_| app.path().app_local_data_dir())
        .context("failed to resolve app config directory")?;
    let _ = APP_CONFIG_DIR.set(dir);
    Ok(())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn app_config_dir() -> Result<PathBuf> {
    APP_CONFIG_DIR
        .get()
        .cloned()
        .context("storage has not been initialized with an app config directory")
}

pub fn state_dir() -> Result<PathBuf> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        Ok(app_config_dir()?.join(APP_NAME))
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let base = dirs::config_dir()
            .or_else(dirs::data_local_dir)
            .or_else(|| APP_CONFIG_DIR.get().cloned())
            .context("no config dir")?;
        Ok(base.join(APP_NAME))
    }
}

pub fn ensure_state_dir() -> Result<PathBuf> {
    let dir = state_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

pub fn config_file() -> Result<PathBuf> {
    Ok(state_dir()?.join("config.toml"))
}

pub fn shared_config_dir() -> Result<PathBuf> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        Ok(app_config_dir()?.join(SHARED_APP_NAME))
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        directories::ProjectDirs::from("com", "kompress", SHARED_APP_NAME)
            .map(|project| project.config_dir().to_path_buf())
            .or_else(|| APP_CONFIG_DIR.get().map(|dir| dir.join(SHARED_APP_NAME)))
            .context("no shared client config directory")
    }
}

pub fn ensure_shared_config_dir() -> Result<PathBuf> {
    let dir = shared_config_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    // `dirs` and `directories` are upgraded separately. Settings are found only while both name
    // the same places.
    #[test]
    fn standard_directories_keep_their_locations() {
        let base = directories::BaseDirs::new().unwrap();
        let user = directories::UserDirs::new().unwrap();
        #[cfg(target_os = "linux")]
        assert_eq!(
            base.config_dir(),
            std::env::var_os("XDG_CONFIG_HOME")
                .map(PathBuf::from)
                .filter(|dir| dir.is_absolute())
                .unwrap_or_else(|| std::env::home_dir().unwrap().join(".config"))
        );
        assert_eq!(state_dir().unwrap(), base.config_dir().join("kompress_client_gui"));
        assert_eq!(dirs::data_local_dir().as_deref(), Some(base.data_local_dir()));
        assert_eq!(dirs::home_dir().as_deref(), Some(base.home_dir()));
        assert_eq!(dirs::document_dir().as_deref(), user.document_dir());
        assert_eq!(dirs::download_dir().as_deref(), user.download_dir());
    }
}
