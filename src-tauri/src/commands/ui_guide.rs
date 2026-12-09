//! Holds the UI guide for the GUI. The webview only reports route, profile, table and
//! the state of its keyboard dispatcher.
use crate::state::{AppState, lock_state};
use kompress_app::ui_guide::{GuidePublisher, GuideSession, GuideTask};
use kompress_app::ui_guide_gui::{GuiGuideInputs, GuiNavItem, GuiScreen, GuiSurface};
use std::sync::RwLock;
use ui_guide::types::ClientKind;

#[derive(Clone)]
struct LastPublish {
    path: String,
    logged_in: bool,
    table: Option<String>,
    surface: GuiSurface,
    navigation: Vec<GuiNavItem>,
    screen: GuiScreen,
    session: Option<GuideSession>,
}

/// The publisher always runs in memory, for the in-app AI helper. The socket for
/// external MCP exists only when the user turned `[ui_guide]` on.
pub struct GuiGuideState {
    publisher: GuidePublisher,
    inputs: RwLock<GuiGuideInputs>,
    last_publish: RwLock<Option<LastPublish>>,
    mcp_enabled: bool,
    _mcp_task: Option<GuideTask>,
}

impl GuiGuideState {
    pub fn in_process_host(&self) -> std::sync::Arc<dyn ui_guide::GuideHost> {
        kompress_app::ui_guide::in_process_host(self.publisher.clone())
    }

    pub fn current_snapshot(&self) -> Option<ui_guide::snapshot::UiSnapshot> {
        self.publisher.current_snapshot()
    }

    pub fn mcp_enabled(&self) -> bool {
        self.mcp_enabled
    }

    /// Re-resolves keybindings and language from `config.toml` text and refreshes
    /// the latest published snapshot without restarting.
    pub fn reload_from_toml(&self, user_toml: &str) {
        let fresh = GuiGuideInputs::read_for_in_process(super::settings::DEFAULT_CONFIG, user_toml);
        if let Ok(last) = self.last_publish.read()
            && let Some(last) = last.as_ref()
        {
            let snapshot = fresh.snapshot(
                &last.path,
                last.logged_in,
                last.table.as_deref(),
                &last.surface,
                &last.navigation,
                &last.screen,
            );
            self.publisher.publish(snapshot, last.session.clone());
        }
        if let Ok(mut inputs) = self.inputs.write() {
            *inputs = fresh;
        }
    }

    /// Reloads the guide's keymap from `config.toml` on disk so manual edits take effect
    /// before the next AI helper turn.
    pub fn reload_from_disk(&self) {
        let user = crate::storage::config_file()
            .ok()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .unwrap_or_default();
        self.reload_from_toml(&user);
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
        return GuiGuideState {
            publisher,
            inputs: RwLock::new(inputs),
            last_publish: RwLock::new(None),
            mcp_enabled: false,
            _mcp_task: None,
        };
    };
    // Tauri's setup hook runs outside its async runtime, and the listener needs it.
    let runtime = tauri::async_runtime::handle();
    let _entered = runtime.inner().enter();
    let task = kompress_app::ui_guide::start(&inputs.config, ClientKind::Gui, publisher.clone());
    GuiGuideState {
        publisher,
        inputs: RwLock::new(inputs),
        last_publish: RwLock::new(None),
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
    navigation: Option<Vec<GuiNavItem>>,
    screen: Option<GuiScreen>,
) -> Result<(), String> {
    if !(guide.mcp_enabled() || ai.is_enabled()) {
        return Ok(());
    }
    let token = lock_state(&state.auth_token, "auth token")?.clone();
    let channel = lock_state(&state.grpc, "grpc")?
        .as_ref()
        .map(|client| client.channel.clone());
    let logged_in = token.is_some();
    let table_opt = Some(table).filter(|name| !name.is_empty());
    let navigation = navigation.unwrap_or_default();
    let screen = screen.unwrap_or_default();
    let session = token.zip(channel).map(|(token, channel)| GuideSession {
        channel,
        token,
        profile: Some(profile).filter(|name| !name.is_empty()),
    });
    let snapshot = guide
        .inputs
        .read()
        .map_err(|_| "UI guide state is unavailable".to_string())?
        .snapshot(
            &path,
            logged_in,
            table_opt.as_deref(),
            &surface,
            &navigation,
            &screen,
        );
    if let Ok(mut last) = guide.last_publish.write() {
        *last = Some(LastPublish {
            path,
            logged_in,
            table: table_opt,
            surface,
            navigation,
            screen,
            session: session.clone(),
        });
    }
    guide.publisher.publish(snapshot, session);
    Ok(())
}
