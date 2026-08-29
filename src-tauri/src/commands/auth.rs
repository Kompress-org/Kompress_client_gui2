use crate::{grpc::GrpcClient, state::AppState};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize, Clone)]
pub struct LoginPayload { pub username: String, pub password: String }

#[derive(Serialize, Clone)]
pub struct AuthResponse {
  pub token: String,
  pub role: String,
  pub username: String,
  pub permissions_len: usize,
  pub timezone: String,
  pub phone_country: String,
}

fn validate_password_change(password: &str, confirmation: &str) -> Result<(), String> {
  if password != confirmation { return Err("Passwords do not match".into()); }
  if password.len() < 8 { return Err("Password must be at least 8 characters".into()); }
  Ok(())
}

#[tauri::command]
pub async fn login(state: State<'_, AppState>, username: String, password: String) -> Result<AuthResponse, String> {
  let endpoint = state.endpoint.lock().unwrap().clone();
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(|e| format!("{e:#}"))?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(|e| format!("{e:#}"))?;
  let resp = auth.login(username.clone(), password).await.map_err(|e| format!("{e:#}"))?;
  let token = resp.access_token.clone();
  let role = resp.role.clone();
  let perms = resp.authorization.as_ref().map(|a| a.permissions.len()).unwrap_or(0);

  // Build the authenticated service clients before taking the state lock. A
  // std::sync::MutexGuard must never survive across an async suspension point.
  let mut grpc = GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  grpc.auth_token = Some(token.clone());
  *state.auth_token.lock().unwrap() = Some(token.clone());
  *state.grpc.lock().unwrap() = Some(grpc);
  let _ = persist_auth_full(&resp, &token);
  Ok(AuthResponse {
    token,
    role,
    username: resp.username.clone(),
    permissions_len: perms,
    timezone: resp.timezone,
    phone_country: resp.phone_country,
  })
}

#[tauri::command]
pub async fn register(
  state: State<'_, AppState>,
  username: String, email: String, password: String, confirmation: String, timezone: String, phone_country: String,
) -> Result<AuthResponse, String> {
  if !password.is_empty() || !confirmation.is_empty() {
    validate_password_change(&password, &confirmation)?;
  }
  let endpoint = state.endpoint.lock().unwrap().clone();
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(|e| format!("{e:#}"))?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(|e| format!("{e:#}"))?;
  let _ = auth.register(username.clone(), email, password.clone(), confirmation, timezone, phone_country).await.map_err(|e| format!("{e:#}"))?;
  // auto-login after register
  login(state, username, password).await
}

#[tauri::command]
pub async fn logout(state: State<'_, AppState>) -> Result<(), String> {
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
  if let Some(client) = state.grpc.lock().unwrap().as_mut() { client.auth_token = None; }
  let _ = std::fs::remove_file(crate::storage::token_file().map_err(|e| e.to_string())?);
  Ok(())
}

#[tauri::command]
pub async fn change_password(state: State<'_, AppState>, current: String, replacement: String, confirmation: String) -> Result<(), String> {
  validate_password_change(&replacement, &confirmation)?;
  let token = state.auth_token.lock().unwrap().clone().ok_or("not authenticated")?;
  let ch = state.grpc.lock().unwrap().as_ref().map(|c| c.channel.clone()).ok_or("not connected")?;
  let mut auth = crate::auth_client::AuthClient::with_channel(ch).await.map_err(|e| e.to_string())?;
  auth.change_password(&token, current, replacement, confirmation).await.map_err(|e| format!("{e:#}"))
}

#[tauri::command]
pub async fn restore_session(state: State<'_, AppState>) -> Result<Option<AuthResponse>, String> {
  let path = crate::storage::token_file().map_err(|e| e.to_string())?;
  if !path.exists() { return Ok(None); }
  let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
  let v: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
  let token = v.get("access_token").and_then(|x| x.as_str()).unwrap_or("").to_string();
  let username = v.get("username").and_then(|x| x.as_str()).unwrap_or("").to_string();
  let timezone = v.get("timezone").and_then(|x| x.as_str()).unwrap_or("").to_string();
  let phone_country = v.get("phone_country").and_then(|x| x.as_str()).unwrap_or("").to_string();
  if token.is_empty() { return Ok(None); }
  // validate token still good, refresh authorization
  let endpoint = state.endpoint.lock().unwrap().clone();
  let channel = crate::grpc::channel_for(&endpoint).await.map_err(|e| e.to_string())?;
  let mut auth = crate::auth_client::AuthClient::with_channel(channel.clone()).await.map_err(|e| e.to_string())?;
  let snap = auth.get_authorization(&token).await.map_err(|_| "session expired".to_string())?;
  *state.auth_token.lock().unwrap() = Some(token.clone());
  let mut grpc = GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  grpc.auth_token = Some(token.clone());
  *state.grpc.lock().unwrap() = Some(grpc);
  Ok(Some(AuthResponse { token, role: snap.role.clone(), username, permissions_len: snap.permissions.len(), timezone, phone_country }))
}

fn persist_auth_full(resp: &common::proto::komp_ac::auth::LoginResponse, token: &str) -> anyhow::Result<()> {
  let path = crate::storage::token_file()?;
  std::fs::create_dir_all(path.parent().unwrap())?;
  let v = serde_json::json!({
    "access_token": token,
    "user_id": resp.user_id,
    "role": resp.role,
    "username": resp.username,
    "timezone": resp.timezone,
    "phone_country": resp.phone_country,
    "selected_profile": serde_json::Value::Null,
  });
  std::fs::write(&path, serde_json::to_string(&v)?)?;
  #[cfg(unix)] {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
  }
  Ok(())
}
