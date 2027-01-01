mod connection_management;
mod ssh_auth;
mod two_factor;
use tauri::Manager;

mod auth_client;
mod commands;
mod grpc;
mod logging;
mod state;
mod storage;
mod wire;

#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_kompress_client_MainActivity_initKeyringContext<'local>(
    mut env: jni::JNIEnv<'local>,
    _this: jni::objects::JObject<'local>,
    context: jni::objects::JObject<'local>,
) {
    if let Err(error) = kompress_app::keyring_store::init_android_keyring(&mut env, &context) {
        tracing::error!(%error, "failed to initialize Android keyring store");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Desktop paths need no running app, so a failed start is recorded too.
    #[cfg(desktop)]
    logging::init();
    // On a phone `tauri dev` loads the page through an HTTP client of its own.
    #[cfg(mobile)]
    common::http_client::install_provider();
    if let Err(error) = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .on_page_load(|webview, payload| {
            tracing::info!(webview = webview.label(), event = ?payload.event(), "page load");
        })
        .setup(|app| {
            storage::init(app.handle())?;
            #[cfg(mobile)]
            logging::init();
            storage::ensure_state_dir()?;
            storage::ensure_shared_config_dir()?;
            app.manage(state::AppState::new());
            app.manage(commands::ui_guide::start());
            app.manage(commands::ai_helper::start());
            Ok(())
        })
        .manage(commands::scheme_lsp::SchemeLspSessions::default())
        .manage(commands::buffers::RecordBuffers::default())
        .manage(commands::record_form::RecordForms::default())
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                if let Err(error) = window
                    .state::<commands::scheme_lsp::SchemeLspSessions>()
                    .close_window(window.label())
                {
                    tracing::error!(%error, "failed to close window language server sessions");
                }
            }
        })
        .invoke_handler(commands::registry::handler())
        .run(tauri::generate_context!())
    {
        tracing::error!(%error, "error while running tauri application");
    }
}
