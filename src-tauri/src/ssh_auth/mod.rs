use crate::{
    connection_management::{self as connections, LoginReply},
    state::AppState,
};
use common::proto::kompress::{connection_management::ClientKind, ssh_auth::KeyInfo};
use kompress_app::{
    connection_management::runtime::VerifiedConnection,
    ssh_auth::{self, AgentKeys, AgentOptions},
};
use tauri::State;
fn error(e: anyhow::Error) -> String {
    crate::commands::command_error(e)
}

#[tauri::command]
pub async fn ssh_agent_keys(agent: AgentOptions) -> Result<AgentKeys, String> {
    ssh_auth::agent::keys(&agent).await.map_err(error)
}
#[tauri::command]
pub async fn ssh_login(
    state: State<'_, AppState>,
    username: String,
    fingerprint: String,
    agent: AgentOptions,
    remember: bool,
    device_label: String,
) -> Result<LoginReply, String> {
    let mut manager = state.connections.lock().await;
    let id = manager.selected(&state).map_err(error)?;
    connections::clear(&state, &mut manager).await?;
    let verified = VerifiedConnection::open(connections::store().map_err(error)?, id)
        .await
        .map_err(error)?;
    let session = verified
        .ssh_login(
            username,
            fingerprint,
            agent,
            ClientKind::Desktop,
            device_label,
            env!("CARGO_PKG_VERSION").into(),
            remember,
        )
        .await
        .map_err(error)?;
    connections::accept_login(&state, &mut manager, session).map_err(error)
}
#[tauri::command]
pub async fn ssh_register_key(
    state: State<'_, AppState>,
    agent: AgentOptions,
    fingerprint: String,
    label: String,
    current_password: String,
) -> Result<(), String> {
    let manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    ssh_auth::register(session, &agent, &fingerprint, label, current_password)
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn ssh_registered_keys(
    state: State<'_, AppState>,
    user_id: Option<String>,
) -> Result<Vec<KeyInfo>, String> {
    let manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    ssh_auth::list(session, user_id.unwrap_or_default())
        .await
        .map_err(error)
}
#[tauri::command]
pub async fn ssh_remove_key(
    state: State<'_, AppState>,
    id: String,
    user_id: Option<String>,
    current_password: String,
) -> Result<bool, String> {
    let mut manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    let result = ssh_auth::remove(session, id, user_id.unwrap_or_default(), current_password).await;
    if result.as_ref().is_ok_and(|ended| *ended) || session.failure().is_some() {
        connections::clear(&state, &mut manager).await?;
    }
    result.map_err(error)
}

#[tauri::command]
pub async fn ssh_verify(
    state: State<'_, AppState>,
    agent: AgentOptions,
    fingerprint: String,
) -> Result<(), String> {
    let manager = state.connections.lock().await;
    ssh_auth::verify(
        manager.session.as_ref().ok_or("Sign in first")?,
        &agent,
        &fingerprint,
    )
    .await
    .map_err(error)
}
