use crate::state::AppState;
use serde::Serialize;
use tauri::State;

#[derive(Serialize)]
pub struct ProfileTree { pub profiles: Vec<String> }

#[tauri::command]
pub async fn list_profiles(state: State<'_, AppState>) -> Result<Vec<String>, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.get_profile_tree().await.map_err(|e| format!("{e:#}"))?;
  // profile tree is hierarchical; flatten to names for the Home profile picker
  let names: Vec<String> = resp.profiles.into_iter().map(|p| p.name).collect();
  Ok(names)
}

#[tauri::command]
pub async fn get_profile_tree(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.get_profile_tree().await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}
