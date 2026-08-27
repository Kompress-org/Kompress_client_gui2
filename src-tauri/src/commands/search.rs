use crate::state::AppState;
use serde::Serialize;
use tauri::State;

#[tauri::command]
pub async fn search(
  state: State<'_, AppState>,
  profile_name: String,
  table_name: Option<String>,
  free_query: String,
  limit: Option<u32>,
  offset: Option<u32>,
) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.search(profile_name, table_name, free_query, vec![], limit, offset, None).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_versions(
  state: State<'_, AppState>,
  profile_name: String,
  table_name: Option<String>,
  free_query: String,
  limit: Option<u32>,
  offset: Option<u32>,
  version_scope: i32,
) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let scope = match version_scope {
    1 => common::proto::komp_ac::search::SearchVersionScope::Archived,
    2 => common::proto::komp_ac::search::SearchVersionScope::All,
    _ => common::proto::komp_ac::search::SearchVersionScope::Current,
  };
  let resp = client.search_versions(profile_name, table_name, free_query, limit, offset, scope).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_journals(
  state: State<'_, AppState>,
  profile_name: String,
  name_query: String,
  page_size: i32,
  page_token: String,
) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.search_journals(profile_name, name_query, page_size, page_token).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}
