use crate::{grpc::GrpcClient, state::AppState};
use komp_app::session::StoredAuthData;
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize)]
struct StoredServerAuth {
  server_id: String,
  endpoint: String,
  auth: StoredAuthData,
}

#[derive(Serialize, Clone)]
pub struct AuthResponse {
  pub token: String,
  pub role: String,
  pub username: String,
  pub permissions_len: usize,
  pub timezone: String,
  pub phone_country: String,
  pub server_id: String,
}

#[tauri::command]
pub async fn login(state: State<'_, AppState>, username: String, password: String) -> Result<AuthResponse, String> {
  let endpoint = state.endpoint.lock().unwrap().clone();
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(crate::commands::command_error)?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(crate::commands::command_error)?;
  let server_id = auth.get_server_identity().await.map_err(crate::commands::command_error)?;
  let resp = auth.login(username.clone(), password).await.map_err(crate::commands::command_error)?;
  let token = resp.access_token.clone();
  let role = resp.role.clone();
  let perms = resp.authorization.as_ref().map(|a| a.permissions.len()).unwrap_or(0);

  // Build the authenticated service clients before taking the state lock. A
  // std::sync::MutexGuard must never survive across an async suspension point.
  let mut grpc = GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  grpc.auth_token = Some(token.clone());
  persist_auth_full(&server_id, &endpoint, &resp, &token).map_err(|e| format!("Failed to store authentication: {e:#}"))?;
  *state.auth_token.lock().unwrap() = Some(token.clone());
  *state.auth_server_id.lock().unwrap() = Some(server_id.clone());
  *state.grpc.lock().unwrap() = Some(grpc);
  Ok(AuthResponse {
    token,
    role,
    username: resp.username.clone(),
    permissions_len: perms,
    timezone: resp.timezone,
    phone_country: resp.phone_country,
    server_id,
  })
}

#[tauri::command]
pub async fn register(
  state: State<'_, AppState>,
  username: String, email: String, password: String, confirmation: String, timezone: String, phone_country: String,
) -> Result<AuthResponse, String> {
  let endpoint = state.endpoint.lock().unwrap().clone();
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(crate::commands::command_error)?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(crate::commands::command_error)?;
  let _ = auth.register(username.clone(), email, Some(password.clone()), Some(confirmation), timezone, phone_country).await.map_err(crate::commands::command_error)?;
  // auto-login after register
  login(state, username, password).await
}

#[tauri::command]
pub async fn logout(state: State<'_, AppState>) -> Result<(), String> {
  let auth_server_id = state.auth_server_id.lock().unwrap().clone();
  let token = state.auth_token.lock().unwrap().clone();
  if let Some(t) = token {
    let channel = { state.grpc.lock().unwrap().as_ref().map(|client| client.channel.clone()) };
    if let Some(ch) = channel {
      if let Ok(mut a) = crate::auth_client::AuthClient::with_channel(ch).await {
        let _ = a.logout(&t).await;
      }
    }
  }
  *state.auth_token.lock().unwrap() = None;
  *state.auth_server_id.lock().unwrap() = None;
  if let Some(client) = state.grpc.lock().unwrap().as_mut() { client.auth_token = None; }
  if let Some(server_id) = auth_server_id {
    let _ = std::fs::remove_file(crate::storage::token_file(&server_id).map_err(crate::commands::command_error)?);
  }
  Ok(())
}

#[tauri::command]
pub async fn change_password(state: State<'_, AppState>, current: String, replacement: String, confirmation: String) -> Result<(), String> {
  let token = state.auth_token.lock().unwrap().clone().ok_or("not authenticated")?;
  let ch = state.grpc.lock().unwrap().as_ref().map(|c| c.channel.clone()).ok_or("not connected")?;
  let mut auth = crate::auth_client::AuthClient::with_channel(ch).await.map_err(crate::commands::command_error)?;
  auth.change_password(&token, current, replacement, confirmation).await.map_err(crate::commands::command_error)?;
  Ok(())
}

#[tauri::command]
pub async fn restore_session(state: State<'_, AppState>) -> Result<Option<AuthResponse>, String> {
  let endpoint = state.endpoint.lock().unwrap().clone();
  clear_active_session(&state);
  let _ = std::fs::remove_file(crate::storage::legacy_token_file().map_err(crate::commands::command_error)?);
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(crate::commands::command_error)?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(crate::commands::command_error)?;
  let server_id = auth.get_server_identity().await.map_err(crate::commands::command_error)?;
  restore_identified_session(&state, channel, server_id).await
}

#[tauri::command]
pub async fn recover_session(state: State<'_, AppState>) -> Result<Option<AuthResponse>, String> {
  let endpoint = state.endpoint.lock().unwrap().clone();
  let previous_server_id = state.auth_server_id.lock().unwrap().clone();
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(crate::commands::command_error)?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(crate::commands::command_error)?;
  let server_id = auth.get_server_identity().await.map_err(crate::commands::command_error)?;
  clear_active_session(&state);
  if previous_server_id.as_deref() == Some(server_id.as_str()) {
    let path = crate::storage::token_file(&server_id).map_err(crate::commands::command_error)?;
    let _ = std::fs::remove_file(path);
    return Ok(None);
  }
  restore_identified_session(&state, channel, server_id).await
}

async fn restore_identified_session(
  state: &AppState,
  channel: tonic::transport::Channel,
  server_id: String,
) -> Result<Option<AuthResponse>, String> {
  let path = crate::storage::token_file(&server_id).map_err(crate::commands::command_error)?;
  if !path.exists() { return Ok(None); }
  let text = std::fs::read_to_string(&path).map_err(crate::commands::command_error)?;
  let stored: StoredServerAuth = match serde_json::from_str(&text) {
    Ok(stored) => stored,
    Err(_) => {
      let _ = std::fs::remove_file(&path);
      return Ok(None);
    }
  };
  if stored.server_id != server_id { return Ok(None); }
  let stored = stored.auth;
  let token = stored.access_token;
  let username = stored.username;
  let timezone = stored.timezone;
  let phone_country = stored.phone_country;
  if token.is_empty() { return Ok(None); }
  // validate token still good, refresh authorization
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(crate::commands::command_error)?;
  let snap = match auth.get_authorization(&token).await {
    Ok(snap) => snap,
    Err(error) if is_unauthenticated(&error) => {
      let _ = std::fs::remove_file(&path);
      return Ok(None);
    }
    Err(error) => return Err(crate::commands::command_error(error)),
  };
  *state.auth_token.lock().unwrap() = Some(token.clone());
  *state.auth_server_id.lock().unwrap() = Some(server_id.clone());
  let mut grpc = GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  grpc.auth_token = Some(token.clone());
  *state.grpc.lock().unwrap() = Some(grpc);
  Ok(Some(AuthResponse { token, role: snap.role.clone(), username, permissions_len: snap.permissions.len(), timezone, phone_country, server_id }))
}

fn persist_auth_full(server_id: &str, endpoint: &str, resp: &common::proto::komp_ac::auth::LoginResponse, token: &str) -> anyhow::Result<()> {
  let path = crate::storage::token_file(server_id)?;
  std::fs::create_dir_all(path.parent().unwrap())?;
  let stored = StoredServerAuth {
    server_id: server_id.to_string(),
    endpoint: endpoint.to_string(),
    auth: StoredAuthData {
      access_token: token.to_string(),
      user_id: resp.user_id.clone(),
      role: resp.role.clone(),
      username: resp.username.clone(),
      timezone: resp.timezone.clone(),
      phone_country: resp.phone_country.clone(),
      selected_profile: None,
    },
  };
  std::fs::write(&path, serde_json::to_string(&stored)?)?;
  #[cfg(unix)] {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
  }
  Ok(())
}

fn clear_active_session(state: &AppState) {
  *state.auth_token.lock().unwrap() = None;
  *state.auth_server_id.lock().unwrap() = None;
  *state.grpc.lock().unwrap() = None;
}

fn is_unauthenticated(error: &anyhow::Error) -> bool {
  error
    .chain()
    .find_map(|cause| cause.downcast_ref::<tonic::Status>())
    .is_some_and(|status| status.code() == tonic::Code::Unauthenticated)
}
