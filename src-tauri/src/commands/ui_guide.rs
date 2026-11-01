//! Holds the UI guide for the GUI. The webview only reports route, profile, table and
//! the state of its keyboard dispatcher.
use crate::state::{AppState, lock_state};
use komp_app::ui_guide::{GuidePublisher, GuideSession, GuideTask};
use komp_app::ui_guide_gui::{GuiGuideInputs, GuiSurface};
use ui_guide::types::ClientKind;

pub struct GuiGuide {
    publisher: GuidePublisher,
    inputs: GuiGuideInputs,
    _task: GuideTask,
}

/// `None` unless the user turned the guide on, so no socket exists by default.
pub struct GuiGuideState(pub Option<GuiGuide>);

pub fn start() -> GuiGuideState {
    let user = crate::storage::config_file()
        .ok()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .unwrap_or_default();
    let Some(inputs) = GuiGuideInputs::read(super::settings::DEFAULT_CONFIG, &user) else {
        return GuiGuideState(None);
    };
    let publisher = GuidePublisher::default();
    publisher.set_action_keys(inputs.action_keys());
    // Tauri's setup hook runs outside its async runtime, and the listener needs it.
    let runtime = tauri::async_runtime::handle();
    let _entered = runtime.inner().enter();
    let task = komp_app::ui_guide::start(&inputs.config, ClientKind::Gui, publisher.clone());
    GuiGuideState(Some(GuiGuide {
        publisher,
        inputs,
        _task: task,
    }))
}

/// Lets the webview skip all guide work when the user has not turned it on.
#[tauri::command]
pub fn ui_guide_enabled(guide: tauri::State<'_, GuiGuideState>) -> bool {
    guide.0.is_some()
}

#[tauri::command]
pub fn ui_guide_publish(
    state: tauri::State<'_, AppState>,
    guide: tauri::State<'_, GuiGuideState>,
    path: String,
    profile: String,
    table: String,
    surface: GuiSurface,
) -> Result<(), String> {
    let Some(guide) = &guide.0 else {
        return Ok(());
    };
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
