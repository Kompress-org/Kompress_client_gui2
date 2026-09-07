use crate::state::AppState;
use common::money::MoneyRounding;
use tauri::State;

#[tauri::command]
pub async fn get_catalog(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_analytics_catalog(profile_name).await.map_err(crate::commands::command_error)?;
  for table in &resp.tables {
    for column in &table.columns {
      MoneyRounding::try_from(column.rounding).map_err(crate::commands::command_error)?;
    }
  }
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn execute_query(state: State<'_, AppState>, profile_name: String, sql: String, max_rows: u32) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let mut stream = client.execute_analytics_query(profile_name, sql, max_rows).await.map_err(crate::commands::command_error)?;
  let mut columns: Vec<serde_json::Value> = vec![];
  let mut rows: Vec<Vec<String>> = vec![];
  let (mut row_count, mut elapsed_ms, mut truncated) = (0u64, 0u64, false);
  while let Some(batch) = stream.message().await.map_err(crate::commands::command_error)? {
    if !batch.columns.is_empty() && columns.is_empty() {
      columns = batch.columns.iter().map(|c| serde_json::json!({"name": c.name})).collect();
    }
    for row in batch.rows {
      if rows.len() < 10_000 {
        rows.push(row.values.iter().map(|v| {
          use common::proto::komp_ac::analytics::analytics_value::Kind;
          match &v.kind {
            Some(Kind::StringValue(s)) => s.clone(),
            Some(Kind::Int64Value(n)) => n.to_string(),
            Some(Kind::Uint64Value(n)) => n.to_string(),
            Some(Kind::DoubleValue(n)) => n.to_string(),
            Some(Kind::BoolValue(b)) => b.to_string(),
            Some(Kind::BytesValue(b)) => b.iter().map(|x| format!("{x:02x}")).collect(),
            _ => String::new(),
          }
        }).collect());
      }
    }
    if batch.is_final { row_count = batch.row_count; elapsed_ms = batch.elapsed_ms; truncated = batch.truncated; }
  }
  Ok(serde_json::json!({"columns": columns, "rows": rows, "row_count": row_count, "elapsed_ms": elapsed_ms, "truncated": truncated}))
}
