use crate::state::AppState;
use common::grpc_error::{ERROR_REASON_METADATA_KEY, ROW_STALE_REASON};
use tauri::State;

fn parse_navigation_mode(value: &str) -> Result<common::proto::komp_ac::tables_data::RowNavigationMode, String> {
  komp_app::navigation::UnfilteredNavigationMode::parse(value)
    .map(Into::into)
    .ok_or_else(|| format!("Unknown record navigation mode: {value}"))
}

fn parse_record_id(value: &str) -> Result<i64, String> {
  value.trim().parse::<i64>().map_err(|_| format!("Invalid record ID: {value}"))
}

fn record_command_error(error: anyhow::Error) -> String {
  if let Some(status) = error.chain().find_map(|cause| cause.downcast_ref::<tonic::Status>()) {
    let reason = status.metadata().get(ERROR_REASON_METADATA_KEY).and_then(|value| value.to_str().ok());
    if reason == Some(ROW_STALE_REASON) {
      return serde_json::json!({
        "kind": ROW_STALE_REASON,
        "code": "FailedPrecondition",
        "message": status.message(),
      }).to_string();
    }
  }
  crate::commands::command_error(error)
}

fn json_with_string_field<T: serde::Serialize>(response: T, field: &str) -> Result<serde_json::Value, String> {
  let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
  let number = value.get(field).and_then(serde_json::Value::as_i64);
  if let (Some(number), Some(object)) = (number, value.as_object_mut()) {
    object.insert(field.to_owned(), serde_json::Value::String(number.to_string()));
  }
  Ok(value)
}

#[tauri::command]
pub async fn get_last_record(state: State<'_, AppState>, profile_name: String, table_name: String, navigation_mode: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_last_table_data(profile_name, table_name, parse_navigation_mode(&navigation_mode)?).await.map_err(crate::commands::command_error)?;
  json_with_string_field(resp, "last_id")
}

#[tauri::command]
pub async fn get_record(state: State<'_, AppState>, profile_name: String, table_name: String, id: String) -> Result<serde_json::Value, String> {
  let id = parse_record_id(&id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_table_data(profile_name, table_name, id).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_record_for_navigation(state: State<'_, AppState>, profile_name: String, table_name: String, id: String, navigation_mode: String) -> Result<serde_json::Value, String> {
  let id = parse_record_id(&id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_table_data_for_navigation(profile_name, table_name, id, parse_navigation_mode(&navigation_mode)?).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn resolve_record_navigation_number(state: State<'_, AppState>, profile_name: String, table_name: String, number: String) -> Result<serde_json::Value, String> {
  let navigation_mode = crate::commands::settings::effective_record_navigation(&format!("{profile_name}/{table_name}"))?;
  let mode = parse_navigation_mode(&navigation_mode)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = if navigation_mode == "id" {
    let id = parse_record_id(&number)?;
    if id <= 0 { return Err("Record ID must be greater than zero".into()); }
    client.get_table_data_for_navigation(profile_name, table_name, id, mode).await
  } else {
    let position = number.trim().parse::<i32>().map_err(|_| format!("Invalid record position: {number}"))?;
    if position <= 0 { return Err("Record position must be greater than zero".into()); }
    client.get_table_data_by_position(profile_name, table_name, position).await
  }.map_err(crate::commands::command_error)?;
  let resolved_id = resp.data.get("id").cloned().ok_or("Navigation lookup returned no record ID")?;
  let mut value = serde_json::to_value(resp).map_err(crate::commands::command_error)?;
  let object = value.as_object_mut().ok_or("Navigation lookup returned an invalid response")?;
  object.insert("resolved_id".into(), serde_json::Value::String(resolved_id));
  object.insert("navigation_mode".into(), serde_json::Value::String(navigation_mode));
  Ok(value)
}

#[tauri::command]
pub async fn get_adjacent_record(state: State<'_, AppState>, profile_name: String, table_name: String, anchor_id: String, direction: i32, navigation_mode: String, anchor_position: u64) -> Result<serde_json::Value, String> {
  let anchor_id = parse_record_id(&anchor_id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let dir = if direction < 0 { common::proto::komp_ac::tables_data::RowIdDirection::Previous } else { common::proto::komp_ac::tables_data::RowIdDirection::Next };
  let resp = client.get_adjacent_table_data(profile_name, table_name, anchor_id, dir, parse_navigation_mode(&navigation_mode)?, anchor_position).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_record_count(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<u64, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  client.get_table_data_count(profile_name, table_name).await.map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn create_record(state: State<'_, AppState>, profile_name: String, table_name: String, data: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let schema = client.get_table_structure(profile_name.clone(), table_name.clone()).await.map_err(crate::commands::command_error)?;
  let raw = json_to_string_map(data)?;
  let map = komp_app::value::convert_and_validate_data(&raw, &schema).map_err(crate::commands::command_error)?;
  let operation = crate::grpc::PostOperation::new();
  let resp = client.post_table_data(profile_name, table_name, map, operation).await.map_err(crate::commands::command_error)?;
  json_with_string_field(resp, "inserted_id")
}

#[tauri::command]
pub async fn update_record(state: State<'_, AppState>, profile_name: String, table_name: String, id: String, data: serde_json::Value, expected_revision: i64) -> Result<serde_json::Value, String> {
  let id = parse_record_id(&id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let schema = client.get_table_structure(profile_name.clone(), table_name.clone()).await.map_err(crate::commands::command_error)?;
  let raw = json_to_string_map(data)?;
  let map = komp_app::value::convert_and_validate_data(&raw, &schema).map_err(crate::commands::command_error)?;
  let resp = client.put_table_data(profile_name, table_name, id, map, expected_revision).await.map_err(record_command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_record(state: State<'_, AppState>, profile_name: String, table_name: String, record_id: String, expected_revision: i64) -> Result<serde_json::Value, String> {
  let record_id = parse_record_id(&record_id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.delete_table_data(profile_name, table_name, record_id, expected_revision).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn archive_record(state: State<'_, AppState>, profile_name: String, table_name: String, record_id: String, expected_revision: i64) -> Result<serde_json::Value, String> {
  let record_id = parse_record_id(&record_id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req = common::proto::komp_ac::tables_data::ArchiveTableDataRequest { profile_name, table_name, id: record_id, expected_revision };
  let resp = client.archive_table_data(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_record_version(state: State<'_, AppState>, profile_name: String, table_name: String, id: String, version: i64) -> Result<serde_json::Value, String> {
  let id = parse_record_id(&id)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_table_data_version(profile_name, table_name, id, version).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

fn json_to_string_map(v: serde_json::Value) -> Result<std::collections::HashMap<String, String>, String> {
  let obj = v.as_object().ok_or("data must be object")?;
  let mut out = std::collections::HashMap::new();
  for (k, val) in obj {
    let raw = match val {
      serde_json::Value::String(value) => value.clone(),
      serde_json::Value::Number(value) => value.to_string(),
      serde_json::Value::Bool(value) => value.to_string(),
      serde_json::Value::Null => String::new(),
      _ => return Err(format!("Record field '{k}' must be a scalar value")),
    };
    out.insert(k.clone(), raw);
  }
  Ok(out)
}

#[cfg(test)]
mod tests {
  use super::{record_command_error, ERROR_REASON_METADATA_KEY, ROW_STALE_REASON};

  #[test]
  fn stale_status_is_serialized_for_the_record_ui() {
    let mut status = tonic::Status::failed_precondition("row changed");
    status.metadata_mut().insert(
      ERROR_REASON_METADATA_KEY,
      tonic::metadata::MetadataValue::from_static(ROW_STALE_REASON),
    );
    let encoded = record_command_error(anyhow::Error::new(status).context("PutTableData failed"));
    let value: serde_json::Value = serde_json::from_str(&encoded).expect("structured error");
    assert_eq!(value["kind"], ROW_STALE_REASON);
    assert_eq!(value["code"], "FailedPrecondition");
    assert_eq!(value["message"], "row changed");
  }
}
