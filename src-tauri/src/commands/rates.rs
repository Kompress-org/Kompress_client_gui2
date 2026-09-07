use crate::state::AppState;
use common::money::MoneyRounding;
use common::proto::komp_ac::ecb::{CurrencyCoverageStatus, ImportBatchStatus};
use tauri::State;

#[tauri::command]
pub async fn get_profile_rate_settings(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_profile_exchange_rate_settings(profile_name).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn add_currency_source(state: State<'_, AppState>, profile_name: String, currency: String, source_id: String, make_default: bool) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.add_profile_currency_source(profile_name, currency, source_id, make_default).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_ecb_status(state: State<'_, AppState>, batch_limit: i32) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.get_ecb_pipeline_status(batch_limit).await.map_err(crate::commands::command_error)?;
  for batch in &resp.batches {
    match ImportBatchStatus::try_from(batch.status) {
      Ok(ImportBatchStatus::Running | ImportBatchStatus::Succeeded | ImportBatchStatus::Failed) => {},
      _ => return Err(format!("Invalid import batch status: {}", batch.status)),
    }
  }
  for coverage in &resp.currency_coverage {
    match CurrencyCoverageStatus::try_from(coverage.status) {
      Ok(CurrencyCoverageStatus::Pending | CurrencyCoverageStatus::Complete) => {},
      _ => return Err(format!("Invalid currency coverage status: {}", coverage.status)),
    }
  }
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_rate_sources(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.list_rate_sources().await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn preview_conversion(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::exchange_rates::PreviewDirectConversionRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.preview_direct_conversion(req).await.map_err(crate::commands::command_error)?;
  MoneyRounding::try_from(resp.rounding_method).map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_evidence(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::exchange_rates::ListConversionEvidenceRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.list_conversion_evidence(req).await.map_err(crate::commands::command_error)?;
  for evidence in &resp.evidence {
    MoneyRounding::try_from(evidence.rounding_method).map_err(crate::commands::command_error)?;
  }
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}
