use crate::{grpc::GrpcClient, state::AppState};
use tauri::State;

#[tauri::command]
pub fn get_endpoint(state: State<AppState>) -> String {
  state.endpoint.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_endpoint(state: State<AppState>, endpoint: String) -> Result<String, String> {
  let endpoint = komp_app::transport::normalize_endpoint(&endpoint).map_err(|e| format!("Invalid endpoint: {e:#}"))?;
  *state.endpoint.lock().unwrap() = endpoint.clone();
  Ok(endpoint)
}

#[tauri::command]
pub async fn test_connection(state: State<'_, AppState>, endpoint: String) -> Result<String, String> {
  let e = if endpoint.is_empty() { state.endpoint.lock().unwrap().clone() } else { endpoint };
  GrpcClient::connect(&e).await.map(|_| "ready".to_string()).map_err(crate::commands::command_error)
}
