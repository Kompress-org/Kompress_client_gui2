use crate::{
    connection_management::{self as connections, AuthResponse},
    state::AppState,
};
use common::proto::kompress::auth::{RecoveryCodes, SecondFactorProof, TotpSetup, TwoFactorStatus};
use tauri::State;
fn error(e: anyhow::Error) -> String {
    crate::commands::command_error(e)
}
#[tauri::command]
pub async fn security_settings(
    state: State<'_, AppState>,
) -> Result<common::proto::kompress::auth::SecuritySettings, String> {
    let mut manager = state.connections.lock().await;
    if let Some(session) = &manager.session {
        return kompress_app::two_factor::settings(session).await.map_err(error);
    }
    let id = manager.selected(&state).map_err(error)?;
    let endpoint = connections::store()
        .and_then(|store| Ok(store.load()?.get(id)?.endpoint.clone()))
        .map_err(error)?;
    let channel = kompress_app::transport::connect_channel(&endpoint)
        .await
        .map_err(error)?;
    kompress_app::two_factor::public_settings(channel)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn save_security_settings(
    state: State<'_, AppState>,
    request: common::proto::kompress::auth::SetSecuritySettingsRequest,
) -> Result<common::proto::kompress::auth::SecuritySettings, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::save_settings(manager.session.as_ref().ok_or("Sign in first")?, request)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn revoke_other_sessions(state: State<'_, AppState>) -> Result<(), String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::revoke_other_sessions(manager.session.as_ref().ok_or("Sign in first")?)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn verify_sensitive_action(
    state: State<'_, AppState>,
    password: String,
    proof: Option<SecondFactorProof>,
) -> Result<(), String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::verify_action(
        manager.session.as_ref().ok_or("Sign in first")?,
        password,
        proof,
    )
    .await
    .map_err(error)
}

#[tauri::command]
pub async fn complete_second_factor(
    state: State<'_, AppState>,
    proof: SecondFactorProof,
) -> Result<AuthResponse, String> {
    let mut manager = state.connections.lock().await;
    let pending = manager
        .pending_login
        .as_mut()
        .ok_or("Sign in again to request a verification code")?;
    let session = pending.complete(proof).await.map_err(error)?;
    manager.pending_login = None;
    connections::activate(&state, &mut manager, session).map_err(error)
}
#[tauri::command]
pub async fn cancel_second_factor(state: State<'_, AppState>) -> Result<(), String> {
    let mut manager = state.connections.lock().await;
    if let Some(pending) = manager.pending_login.take() {
        pending.cancel().await.map_err(error)?;
    }
    Ok(())
}
#[tauri::command]
pub async fn totp_status(state: State<'_, AppState>) -> Result<TwoFactorStatus, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::status(manager.session.as_ref().ok_or("Sign in first")?)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn totp_begin(state: State<'_, AppState>, password: String) -> Result<TotpSetup, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::begin(manager.session.as_ref().ok_or("Sign in first")?, password)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn totp_confirm(
    state: State<'_, AppState>,
    code: String,
) -> Result<RecoveryCodes, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::confirm(manager.session.as_ref().ok_or("Sign in first")?, code)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn totp_disable(
    state: State<'_, AppState>,
    password: String,
    proof: Option<SecondFactorProof>,
) -> Result<TwoFactorStatus, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::disable(
        manager.session.as_ref().ok_or("Sign in first")?,
        password,
        proof,
    )
    .await
    .map_err(error)
}
#[tauri::command]
pub async fn totp_regenerate(
    state: State<'_, AppState>,
    password: String,
    proof: Option<SecondFactorProof>,
) -> Result<RecoveryCodes, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::regenerate(
        manager.session.as_ref().ok_or("Sign in first")?,
        password,
        proof,
    )
    .await
    .map_err(error)
}

#[tauri::command]
pub async fn totp_recover_codes(
    state: State<'_, AppState>,
    password: String,
) -> Result<RecoveryCodes, String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::recover_codes(manager.session.as_ref().ok_or("Sign in first")?, password)
        .await
        .map_err(error)
}

#[tauri::command]
pub async fn totp_cancel_setup(state: State<'_, AppState>) -> Result<(), String> {
    let manager = state.connections.lock().await;
    kompress_app::two_factor::cancel_setup(manager.session.as_ref().ok_or("Sign in first")?)
        .await
        .map_err(error)
}
