use common::proto::komp_ac::{connection_management::ClientKind, passkeys::PasskeyInfo};
use komp_app::{connection_management::runtime::VerifiedConnection, passkeys};
use tauri::State;
use crate::{state::AppState, connection_management::{self, AuthResponse}};

fn error(error: anyhow::Error) -> String { crate::commands::command_error(error) }

#[tauri::command]
pub async fn passkey_login(state: State<'_, AppState>, username: String, remember: Option<bool>, device_label: Option<String>) -> Result<AuthResponse, String> {
    let mut manager = state.connections.lock().await;
    let id = manager.selected(&state).map_err(error)?;
    connection_management::clear(&state, &mut manager).await;
    let verified = VerifiedConnection::open(connection_management::store().map_err(error)?, id).await.map_err(error)?;
    let session = verified.passkey_login(username, ClientKind::Desktop, device_label.unwrap_or_else(|| "Desktop".into()),
        env!("CARGO_PKG_VERSION").into(), remember.unwrap_or(false)).await.map_err(error)?;
    connection_management::activate(&state, &mut manager, session).map_err(error)
}

#[tauri::command]
pub async fn passkeys_list(state: State<'_, AppState>) -> Result<Vec<PasskeyInfo>, String> {
    let manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    session.renew(false).await.map_err(error)?;
    passkeys::list(session.channel.clone(), &session.handle).await.map_err(error)
}

#[tauri::command]
pub async fn passkeys_register(state: State<'_, AppState>, label: String, current_password: String) -> Result<(), String> {
    let manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    session.renew(false).await.map_err(error)?;
    passkeys::register(session.channel.clone(), &session.handle, label, current_password).await.map_err(error)
}

#[tauri::command]
pub async fn passkeys_remove(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    session.renew(false).await.map_err(error)?;
    passkeys::remove(session.channel.clone(), &session.handle, id).await.map_err(error)?;
    let forgotten = session.forget().await.map_err(error);
    connection_management::clear(&state, &mut manager).await;
    forgotten
}
