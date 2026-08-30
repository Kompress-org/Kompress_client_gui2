use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn get_table_definition(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let catalog = client.get_table_catalog(Some(profile_name.clone())).await.map_err(|e| format!("{e:#}"))?;
  let table = catalog.tables.into_iter().find(|t| t.name == table_name).ok_or("table not found")?;
  serde_json::to_value(table).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn put_table_definition(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::PutTableDefinitionRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.put_table_definition(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn add_table_columns(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::AddTableColumnsRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.add_table_columns(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_table(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req = common::proto::komp_ac::table_definition::DeleteTableRequest { profile_name, table_name };
  let resp = client.delete_table(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn copy_profile(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::CopyProfileRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.copy_profile(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_column_history(state: State<'_, AppState>, profile_name: String, table_name: Option<String>) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let table_definition_id = if let Some(table_name) = table_name {
    let catalog = client.get_table_catalog(Some(profile_name.clone())).await.map_err(|e| format!("{e:#}"))?;
    Some(catalog.tables.into_iter().find(|table| table.name == table_name).ok_or("table not found")?.id)
  } else {
    None
  };
  let req = common::proto::komp_ac::table_definition::GetColumnAliasRenameHistoryRequest { profile_name, table_definition_id };
  let resp = client.get_column_alias_rename_history(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn create_from_template(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::CreateInvoiceTemplateTableRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.create_invoice_template_table(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_column_presentation(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::SetColumnPresentationRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.set_column_presentation(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_column_form_visibility(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::SetColumnFormVisibilityRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.set_column_form_visibility(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}
