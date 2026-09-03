use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn get_journal(state: State<'_, AppState>, profile_name: String, journal_id: String) -> Result<serde_json::Value, String> {
  let journal_id = journal_id.parse::<i64>().map_err(|_| "invalid journal id".to_string())?;
  if journal_id <= 0 { return Err("invalid journal id".to_string()); }
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let response = client.get_journal(profile_name, journal_id).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(response).map_err(crate::commands::command_error)
}
