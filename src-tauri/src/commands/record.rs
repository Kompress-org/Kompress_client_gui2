use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn get_last_record(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.get_last_table_data(profile_name, table_name).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_record(state: State<'_, AppState>, profile_name: String, table_name: String, id: i64) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.get_table_data(profile_name, table_name, id).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_adjacent_record(state: State<'_, AppState>, profile_name: String, table_name: String, anchor_id: i64, direction: i32) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let dir = if direction < 0 { common::proto::komp_ac::tables_data::RowIdDirection::Previous } else { common::proto::komp_ac::tables_data::RowIdDirection::Next };
  let resp = client.get_adjacent_table_data(profile_name, table_name, anchor_id, dir).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_record_count(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<u64, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  client.get_table_data_count(profile_name, table_name).await.map_err(|e| format!("{e:#}"))
}

#[tauri::command]
pub async fn create_record(state: State<'_, AppState>, profile_name: String, table_name: String, data: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let map = json_to_value_map(data)?;
  let op = crate::grpc::PostOperationLike::new();
  let resp = client.post_table_data(profile_name, table_name, map, op.into()).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_record(state: State<'_, AppState>, profile_name: String, table_name: String, id: i64, data: serde_json::Value, expected_revision: i64) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let map = json_to_value_map(data)?;
  let resp = client.put_table_data(profile_name, table_name, id, map, expected_revision).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_record(state: State<'_, AppState>, profile_name: String, table_name: String, record_id: i64, expected_revision: i64) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.delete_table_data(profile_name, table_name, record_id, expected_revision).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn archive_record(state: State<'_, AppState>, profile_name: String, table_name: String, record_id: i64) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let req = common::proto::komp_ac::tables_data::ArchiveTableDataRequest { profile_name, table_name, record_id };
  let resp = client.archive_table_data(req).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_record_version(state: State<'_, AppState>, profile_name: String, table_name: String, id: i64, version: i64) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
  client.auth_token = token;
  let resp = client.get_table_data_version(profile_name, table_name, id, version).await.map_err(|e| format!("{e:#}"))?;
  serde_json::to_value(resp).map_err(|e| e.to_string())
}

fn json_to_value_map(v: serde_json::Value) -> Result<std::collections::HashMap<String, prost_types::Value>, String> {
  let obj = v.as_object().ok_or("data must be object")?;
  let mut out = std::collections::HashMap::new();
  for (k, val) in obj {
    let pv = match val {
      serde_json::Value::String(s) => prost_types::Value { kind: Some(prost_types::value::Kind::StringValue(s.clone())) },
      serde_json::Value::Number(n) => prost_types::Value { kind: Some(prost_types::value::Kind::StringValue(n.to_string())) },
      serde_json::Value::Bool(b) => prost_types::Value { kind: Some(prost_types::value::Kind::BoolValue(*b)) },
      serde_json::Value::Null => prost_types::Value { kind: Some(prost_types::value::Kind::NullValue(0)) },
      _ => prost_types::Value { kind: Some(prost_types::value::Kind::StringValue(val.to_string())) },
    };
    out.insert(k.clone(), pv);
  }
  Ok(out)
}
