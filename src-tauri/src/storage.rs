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
        let base = directories::BaseDirs::new().map(|dirs| dirs.config_dir().to_path_buf());
        // BaseDirs needs a home directory and, on Windows, both AppData folders.
        #[cfg(windows)]
        let base = base
            .or_else(dirs_sys::known_folder_roaming_app_data)
            .or_else(dirs_sys::known_folder_local_app_data);
        #[cfg(all(unix, not(target_os = "macos")))]
        let base = base.or_else(|| {
            ["XDG_CONFIG_HOME", "XDG_DATA_HOME"].into_iter()
                .filter_map(std::env::var_os)
                .map(PathBuf::from)
                .find(|path| path.is_absolute())
        });
        let base = base.or_else(|| APP_CONFIG_DIR.get().cloned())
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

#[cfg(all(test, not(any(target_os = "android", target_os = "ios"))))]
mod tests {
    use super::*;

    #[test]
    fn desktop_state_and_shared_settings_use_distinct_roots() {
        let base = directories::BaseDirs::new().unwrap();
        let shared = directories::ProjectDirs::from("com", "kompress", "kompress_client").unwrap();
        assert_eq!(config_file().unwrap(), base.config_dir().join("kompress_client_gui/config.toml"));
        assert_eq!(shared_config_dir().unwrap(), shared.config_dir());
    }
}
