//! The in-app AI helper for the GUI. It calls the UI guide in this process through
//! `GuiGuideState::in_process_host`, and never touches the `[ui_guide]` MCP socket.
//! API keys live only in the OS credential store; they never reach config, events or errors.
use kompress_app::ai_helper::{
    AiHelperConfig, AiProviderKind, AiProviderPreset, ChatMessage, ChatRole, ChatStreamEvent,
    ConnectionTestResult, ModelInfo, TurnRequest,
};
use serde::Serialize;
use std::path::Path;
use std::sync::{Arc, RwLock};
use tauri::Emitter;
use tokio::sync::Mutex;
use tokio::task::AbortHandle;
use toml_edit::{DocumentMut, Item};
use ui_guide::types::Language;

const MAX_HISTORY: usize = 40;
const MISSING_KEY: &str =
    "API key is not configured for this provider. Add it in Settings → AI Helper.";
const UNAVAILABLE: &str = "AI helper settings are unavailable; restart the client";
static CONFIG_FILE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub struct AiHelperState {
    config: RwLock<AiHelperConfig>,
    history: Arc<Mutex<Vec<ChatMessage>>>,
    active_task: Arc<Mutex<Option<(String, AbortHandle)>>>,
}

pub fn start() -> AiHelperState {
    let user = crate::storage::config_file()
        .ok()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .unwrap_or_default();
    AiHelperState {
        config: RwLock::new(AiHelperConfig::from_toml(&user)),
        history: Arc::default(),
        active_task: Arc::default(),
    }
}

impl AiHelperState {
    pub fn is_enabled(&self) -> bool {
        self.config
            .read()
            .map(|config| config.enabled)
            .unwrap_or(false)
    }

    fn config(&self) -> Result<AiHelperConfig, String> {
        self.config
            .read()
            .map(|config| config.clone())
            .map_err(|_| UNAVAILABLE.to_string())
    }

    fn set_config(&self, config: AiHelperConfig) -> Result<(), String> {
        *self.config.write().map_err(|_| UNAVAILABLE.to_string())? = config;
        Ok(())
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct AiHelperSettingsView {
    pub config: AiHelperConfig,
    pub has_api_key: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct AiHelperStreamEnvelope {
    pub request_id: String,
    pub event: ChatStreamEvent,
}

#[derive(Clone, Debug, Serialize)]
pub struct AiHelperConfigChanged {
    pub enabled: bool,
}

/// Credential stores are synchronous and may block, so they run off the async workers.
async fn blocking<T, F>(work: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "The AI helper task stopped unexpectedly".to_string())?
}

/// A typed-in key wins; otherwise the saved one.
async fn resolve_api_key(
    provider: AiProviderKind,
    api_key_override: Option<String>,
) -> Result<Option<String>, String> {
    let typed = api_key_override
        .map(|key| key.trim().to_string())
        .filter(|key| !key.is_empty());
    if typed.is_some() {
        return Ok(typed);
    }
    blocking(move || kompress_app::ai_helper::get_api_key(provider)).await
}

fn apply_config(doc: &mut DocumentMut, config: &AiHelperConfig) {
    let section = doc
        .as_table_mut()
        .entry("ai_helper")
        .or_insert_with(|| Item::Table(toml_edit::Table::new()));
    if !section.is_table() {
        *section = Item::Table(toml_edit::Table::new());
    }
    let Some(table) = section.as_table_mut() else {
        return;
    };
    table["enabled"] = toml_edit::value(config.enabled);
    table["provider"] = toml_edit::value(config.provider.as_str());
    table["base_url"] = toml_edit::value(config.base_url.as_str());
    table["model"] = toml_edit::value(config.model.as_str());
    table["include_admin_tools"] = toml_edit::value(config.include_admin_tools);
    table["max_tool_rounds"] = toml_edit::value(i64::from(config.max_tool_rounds));
}

fn write_document(path: &Path, doc: &DocumentMut) -> Result<(), String> {
    let temporary = path.with_file_name(format!(
        "{}.tmp-{}",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("config.toml"),
        uuid::Uuid::new_v4()
    ));
    std::fs::write(&temporary, doc.to_string())
        .map_err(|error| format!("Failed to write config.toml: {error}"))?;
    if let Err(error) = std::fs::rename(&temporary, path) {
        let _ = std::fs::remove_file(&temporary);
        return Err(format!("Failed to replace config.toml: {error}"));
    }
    Ok(())
}

fn save_config_file(config: &AiHelperConfig) -> Result<(), String> {
    let _guard = CONFIG_FILE_LOCK
        .lock()
        .map_err(|_| UNAVAILABLE.to_string())?;
    crate::storage::ensure_state_dir()
        .map_err(|error| format!("Failed to create config directory: {error}"))?;
    let path = crate::storage::config_file().map_err(crate::commands::command_error)?;
    let mut doc: DocumentMut = if path.exists() {
        let text = std::fs::read_to_string(&path)
            .map_err(|error| format!("Failed to read config.toml: {error}"))?;
        text.parse()
            .map_err(|error| format!("Failed to parse config.toml: {error}"))?
    } else {
        DocumentMut::new()
    };
    apply_config(&mut doc, config);
    write_document(&path, &doc)
}

fn language(language: Option<&str>) -> Language {
    match language {
        Some("sk") => Language::Slovak,
        Some("cs") => Language::Czech,
        _ => Language::English,
    }
}

#[tauri::command]
pub fn ai_helper_presets() -> Vec<AiProviderPreset> {
    kompress_app::ai_helper::presets()
}

#[tauri::command]
pub async fn ai_helper_get_config(
    state: tauri::State<'_, AiHelperState>,
) -> Result<AiHelperSettingsView, String> {
    let config = state.config()?;
    let provider = config.provider;
    let has_api_key = blocking(move || Ok(kompress_app::ai_helper::has_api_key(provider))).await?;
    Ok(AiHelperSettingsView {
        config,
        has_api_key,
    })
}

#[tauri::command]
pub async fn ai_helper_provider_key_status(provider: AiProviderKind) -> bool {
    blocking(move || Ok(kompress_app::ai_helper::has_api_key(provider)))
        .await
        .unwrap_or(false)
}

#[tauri::command]
pub async fn ai_helper_delete_api_key(
    app: tauri::AppHandle,
    state: tauri::State<'_, AiHelperState>,
    provider: AiProviderKind,
) -> Result<(), String> {
    blocking(move || kompress_app::ai_helper::delete_api_key(provider)).await?;
    let _ = app.emit(
        "ai-helper:config-changed",
        AiHelperConfigChanged {
            enabled: state.is_enabled(),
        },
    );
    Ok(())
}

#[tauri::command]
pub async fn ai_helper_save_config(
    app: tauri::AppHandle,
    state: tauri::State<'_, AiHelperState>,
    mut config: AiHelperConfig,
    api_key: Option<String>,
    clear_api_key: Option<bool>,
) -> Result<AiHelperSettingsView, String> {
    config.max_tool_rounds = config.max_tool_rounds.clamp(1, 10);
    if config.enabled {
        config.validate()?;
    } else if !config.base_url.trim().is_empty() {
        config.validate_base_url()?;
    }
    let saved = config.clone();
    // The key goes first, so a failing credential store leaves config.toml untouched.
    let has_api_key = blocking(move || {
        let provider = saved.provider;
        if clear_api_key == Some(true) {
            kompress_app::ai_helper::delete_api_key(provider)?;
        } else if let Some(key) = api_key.as_deref().filter(|key| !key.trim().is_empty()) {
            kompress_app::ai_helper::set_api_key(provider, key.trim())?;
        }
        save_config_file(&saved)?;
        Ok(kompress_app::ai_helper::has_api_key(provider))
    })
    .await?;
    state.set_config(config.clone())?;
    let _ = app.emit(
        "ai-helper:config-changed",
        AiHelperConfigChanged {
            enabled: config.enabled,
        },
    );
    Ok(AiHelperSettingsView {
        config,
        has_api_key,
    })
}

#[tauri::command]
pub async fn ai_helper_test_connection(
    config: AiHelperConfig,
    api_key_override: Option<String>,
) -> Result<ConnectionTestResult, String> {
    let key = resolve_api_key(config.provider, api_key_override).await?;
    kompress_app::ai_helper::test_connection(&config, key.as_deref()).await
}

#[tauri::command]
pub async fn ai_helper_list_models(
    config: AiHelperConfig,
    api_key_override: Option<String>,
) -> Result<Vec<ModelInfo>, String> {
    let key = resolve_api_key(config.provider, api_key_override).await?;
    kompress_app::ai_helper::list_models(&config, key.as_deref()).await
}

/// Starts a turn and returns at once; progress arrives as `ai-helper:stream` events.
/// A newer message replaces a running turn.
#[tauri::command]
pub async fn ai_helper_send_message(
    app: tauri::AppHandle,
    state: tauri::State<'_, AiHelperState>,
    guide: tauri::State<'_, super::ui_guide::GuiGuideState>,
    request_id: String,
    message: String,
    language: Option<String>,
) -> Result<(), String> {
    if message.trim().is_empty() {
        return Err("Type a message.".to_string());
    }
    if request_id.trim().is_empty() {
        return Err("The request has no id.".to_string());
    }
    let config = state.config()?;
    if !config.enabled {
        return Err("The AI helper is turned off. Turn it on in Settings → AI Helper.".to_string());
    }
    let provider = config.provider;
    let api_key = blocking(move || kompress_app::ai_helper::get_api_key(provider)).await?;
    if config.preset().requires_api_key && api_key.is_none() {
        return Err(MISSING_KEY.to_string());
    }
    let user_message = message.trim().to_string();
    let request = TurnRequest {
        config,
        api_key,
        language: self::language(language.as_deref()),
        history: state.history.lock().await.clone(),
        user_message: user_message.clone(),
    };
    guide.reload_from_disk();
    let host = guide.in_process_host();
    let snapshot = guide.current_snapshot();
    let history = state.history.clone();
    let active = state.active_task.clone();

    // Held until the new task is stored, so a fast turn cannot clear its slot first.
    let mut slot = state.active_task.lock().await;
    if let Some((_, previous)) = slot.take() {
        previous.abort();
    }
    let id = request_id.clone();
    let task = tauri::async_runtime::spawn(async move {
        let emit_id = id.clone();
        let result = kompress_app::ai_helper::run_turn(host, snapshot, request, move |event| {
            let _ = app.emit(
                "ai-helper:stream",
                AiHelperStreamEnvelope {
                    request_id: emit_id.clone(),
                    event,
                },
            );
        })
        .await;
        // `run_turn` already emitted `Error` on failure.
        // Do not save an unanswered fallback into history, or the next message will
        // inherit the unresolved turn.
        if let Ok(output) = result
            && output.answered
        {
            let mut history = history.lock().await;
            history.push(ChatMessage {
                role: ChatRole::User,
                content: user_message,
            });
            history.push(ChatMessage {
                role: ChatRole::Assistant,
                content: output.reply,
            });
            let excess = history.len().saturating_sub(MAX_HISTORY);
            history.drain(..excess);
        }
        let mut active = active.lock().await;
        if active
            .as_ref()
            .is_some_and(|(active_id, _)| *active_id == id)
        {
            *active = None;
        }
    });
    *slot = Some((request_id, task.inner().abort_handle()));
    Ok(())
}

#[tauri::command]
pub async fn ai_helper_cancel(
    state: tauri::State<'_, AiHelperState>,
    request_id: Option<String>,
) -> Result<(), String> {
    let mut slot = state.active_task.lock().await;
    let matches = slot
        .as_ref()
        .is_some_and(|(active_id, _)| request_id.as_deref().is_none_or(|id| id == active_id));
    if matches && let Some((_, task)) = slot.take() {
        task.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_helper_clear_history(state: tauri::State<'_, AiHelperState>) -> Result<(), String> {
    if let Some((_, task)) = state.active_task.lock().await.take() {
        task.abort();
    }
    state.history.lock().await.clear();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saved(existing: &str, config: &AiHelperConfig) -> String {
        let mut doc: DocumentMut = existing.parse().unwrap();
        apply_config(&mut doc, config);
        doc.to_string()
    }

    #[test]
    fn saving_keeps_other_sections_and_round_trips() {
        let existing = concat!(
            "# my settings\n[ui_guide]\nenabled = true # keep me\n\n",
            "[colors]\ntheme = \"nord\"\n",
        );
        let config = AiHelperConfig {
            enabled: true,
            provider: AiProviderKind::Anthropic,
            base_url: "https://proxy.example/v1".into(),
            model: "claude-x".into(),
            include_admin_tools: true,
            max_tool_rounds: 4,
        };
        let text = saved(existing, &config);
        assert!(text.starts_with(existing), "{text}");
        assert!(text.contains("enabled = true # keep me"));
        assert!(text.contains("theme = \"nord\""));
        assert!(text.contains("provider = \"anthropic\""));
        assert_eq!(AiHelperConfig::from_toml(&text), config);

        let off = AiHelperConfig {
            enabled: false,
            ..config
        };
        let text = saved(&text, &off);
        assert_eq!(AiHelperConfig::from_toml(&text), off);
        assert_eq!(text.matches("[ai_helper]").count(), 1);
        assert!(text.contains("theme = \"nord\""));
    }

    #[test]
    fn saving_writes_only_the_config_fields() {
        let text = saved("", &AiHelperConfig::default());
        let doc: DocumentMut = text.parse().unwrap();
        let keys: Vec<&str> = doc["ai_helper"]
            .as_table()
            .unwrap()
            .iter()
            .map(|(key, _)| key)
            .collect();
        assert_eq!(
            keys,
            [
                "enabled",
                "provider",
                "base_url",
                "model",
                "include_admin_tools",
                "max_tool_rounds"
            ]
        );
        assert!(!text.to_lowercase().contains("key ="));
        assert!(!text.contains("api_key"));
    }

    #[test]
    fn a_broken_ai_helper_value_is_replaced_by_a_table() {
        let text = saved(
            "ai_helper = 3\n[colors]\ntheme = \"nord\"\n",
            &AiHelperConfig::default(),
        );
        assert_eq!(AiHelperConfig::from_toml(&text), AiHelperConfig::default());
        assert!(text.contains("theme = \"nord\""));
    }
}
