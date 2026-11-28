//! Holds the UI guide for the GUI. The webview only reports route, profile, table and
//! the state of its keyboard dispatcher.
use crate::state::{AppState, lock_state};
use komp_app::ui_guide::{GuidePublisher, GuideSession, GuideTask};
use komp_app::ui_guide_gui::{GuiGuideInputs, GuiSurface};
use ui_guide::types::ClientKind;

/// The publisher always runs in memory, for the in-app AI helper. The socket for
/// external MCP exists only when the user turned `[ui_guide]` on.
pub struct GuiGuideState {
    publisher: GuidePublisher,
    inputs: GuiGuideInputs,
    mcp_enabled: bool,
    _mcp_task: Option<GuideTask>,
}

impl GuiGuideState {
    pub fn in_process_host(&self) -> std::sync::Arc<dyn ui_guide::GuideHost> {
        komp_app::ui_guide::in_process_host(self.publisher.clone())
    }

    pub fn current_snapshot(&self) -> Option<ui_guide::snapshot::UiSnapshot> {
        self.publisher.current_snapshot()
    }

    pub fn mcp_enabled(&self) -> bool {
        self.mcp_enabled
    }
}

pub fn start() -> GuiGuideState {
    let user = crate::storage::config_file()
        .ok()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .unwrap_or_default();
    let publisher = GuidePublisher::default();
    let Some(inputs) = GuiGuideInputs::read(super::settings::DEFAULT_CONFIG, &user) else {
        let inputs = GuiGuideInputs::read_for_in_process(super::settings::DEFAULT_CONFIG, &user);
        publisher.set_action_keys(inputs.action_keys());
        return GuiGuideState {
            publisher,
            inputs,
            mcp_enabled: false,
            _mcp_task: None,
        };
    };
    publisher.set_action_keys(inputs.action_keys());
    // Tauri's setup hook runs outside its async runtime, and the listener needs it.
    let runtime = tauri::async_runtime::handle();
    let _entered = runtime.inner().enter();
    let task = komp_app::ui_guide::start(&inputs.config, ClientKind::Gui, publisher.clone());
    GuiGuideState {
        publisher,
        inputs,
        mcp_enabled: true,
        _mcp_task: Some(task),
    }
}

/// Lets the webview skip all guide work unless MCP or the AI helper is on.
#[tauri::command]
pub fn ui_guide_enabled(
    guide: tauri::State<'_, GuiGuideState>,
    ai: tauri::State<'_, super::ai_helper::AiHelperState>,
) -> bool {
    guide.mcp_enabled() || ai.is_enabled()
}

#[tauri::command]
pub fn ui_guide_publish(
    state: tauri::State<'_, AppState>,
    guide: tauri::State<'_, GuiGuideState>,
    ai: tauri::State<'_, super::ai_helper::AiHelperState>,
    path: String,
    profile: String,
    table: String,
    surface: GuiSurface,
) -> Result<(), String> {
    if !(guide.mcp_enabled() || ai.is_enabled()) {
        return Ok(());
    }
    let token = lock_state(&state.auth_token, "auth token")?.clone();
    let channel = lock_state(&state.grpc, "grpc")?
        .as_ref()
        .map(|client| client.channel.clone());
    let table = Some(table.as_str()).filter(|name| !name.is_empty());
    let snapshot = guide.inputs.snapshot(&path, token.is_some(), table, &surface);
    let session = token.zip(channel).map(|(token, channel)| GuideSession {
        channel,
        token,
        profile: Some(profile).filter(|name| !name.is_empty()),
    });
    guide.publisher.publish(snapshot, session);
    Ok(())
}
