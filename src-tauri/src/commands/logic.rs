#[path = "logic_shorthand.rs"]
mod shorthand;

#[tauri::command]
pub fn expand_logic_references(script: String, current_table: String) -> String {
  shorthand::expand_script_reference_shorthand(&script, &current_table)
}

use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn get_table_scripts(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_table_scripts(profile_name, table_name).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn post_table_script(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_script::PostTableScriptRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.post_table_script(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}
