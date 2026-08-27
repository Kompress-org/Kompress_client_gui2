use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn list_documents(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req = common::proto::komp_ac::document_data::GetDocumentsRequest { schema_id: None, limit: 500, template_name: None };
  let resp = client.get_documents(req).await.map_err(|e| format!("{e:#}"))?;
  let mut value = serde_json::to_value(resp).map_err(|e| e.to_string())?;
  if let Some(documents) = value.get_mut("documents").and_then(serde_json::Value::as_array_mut) {
    documents.retain(|document| {
      document.get("source_records").or_else(|| document.get("sourceRecords"))
        .and_then(serde_json::Value::as_array)
        .is_some_and(|sources| sources.iter().any(|source| {
          source.get("profile_name").or_else(|| source.get("profileName")).and_then(serde_json::Value::as_str) == Some(profile_name.as_str())
            && source.get("table_name").or_else(|| source.get("tableName")).and_then(serde_json::Value::as_str) == Some(table_name.as_str())
        }))
    });
  }
  Ok(value)
}

#[tauri::command]
pub async fn get_document(state: State<'_, AppState>, id: i64) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req = common::proto::komp_ac::document_data::GetDocumentRequest { document_id: id };
  let resp = client.get_document(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_document_version(state: State<'_, AppState>, id: i64, version: i32) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req = common::proto::komp_ac::document_data::GetDocumentVersionRequest { document_id: id, version_number: version };
  let resp = client.get_document_version(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn save_document(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::document_data::SaveDocumentRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.save_document(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_document(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req: common::proto::komp_ac::document_data::UpdateDocumentRequest = serde_json::from_value(payload).map_err(|e| e.to_string())?;
  let resp = client.update_document(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}
