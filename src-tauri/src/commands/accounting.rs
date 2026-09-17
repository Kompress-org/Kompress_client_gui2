use crate::state::AppState;
use common::proto::komp_ac::accounting::{
  ConfigureAccountingPeriodRequest, GenerateAccountingTransferRequest, ListUnbalancedJournalsRequest,
  MapOpeningBalanceAccountRequest, UnmapOpeningBalanceAccountRequest,
};
use tauri::State;

fn positive_id(value: &str, name: &str) -> Result<i64, String> {
  let id = value.parse::<i64>().map_err(|_| format!("invalid {name}"))?;
  if id <= 0 { return Err(format!("invalid {name}")); }
  Ok(id)
}

fn client(state: &State<'_, AppState>) -> Result<crate::grpc::GrpcClient, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  Ok(client)
}

fn json_with_string_ids<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
  fn visit(value: &mut serde_json::Value) {
    match value {
      serde_json::Value::Object(object) => {
        for (key, item) in object {
          if (key == "id" || key.ends_with("_id")) && item.is_i64() {
            *item = serde_json::Value::String(item.as_i64().unwrap().to_string());
          } else {
            visit(item);
          }
        }
      }
      serde_json::Value::Array(items) => items.iter_mut().for_each(visit),
      _ => {}
    }
  }
  let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
  visit(&mut value);
  Ok(value)
}

#[tauri::command]
pub async fn get_journal(state: State<'_, AppState>, profile_name: String, journal_id: String) -> Result<serde_json::Value, String> {
  let journal_id = positive_id(&journal_id, "journal id")?;
  let mut client = client(&state)?;
  let response = client.get_journal(profile_name, journal_id).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn get_accounting_period(state: State<'_, AppState>, period_id: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.get_accounting_period(positive_id(&period_id, "period id")?).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn close_journal(state: State<'_, AppState>, profile_name: String, journal_id: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.close_journal(profile_name, positive_id(&journal_id, "journal id")?).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn reopen_journal(state: State<'_, AppState>, profile_name: String, journal_id: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.reopen_journal(profile_name, positive_id(&journal_id, "journal id")?).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn resolve_conversion_evidence_target(state: State<'_, AppState>, profile_name: String, table_definition_id: String, evidence_id: String) -> Result<serde_json::Value, String> {
  let table_definition_id = positive_id(&table_definition_id, "conversion table id")?;
  let evidence_id = positive_id(&evidence_id, "conversion evidence id")?;
  let catalog = client(&state)?.get_table_catalog(Some(profile_name)).await.map_err(crate::commands::command_error)?;
  let table = catalog.tables.into_iter().find(|table| table.id == table_definition_id)
    .ok_or("Conversion evidence table is not available in this profile")?;
  Ok(serde_json::json!({ "profile_name": table.profile_name, "table_name": table.name, "record_id": evidence_id.to_string() }))
}

#[tauri::command]
pub async fn get_accounting_status(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.get_accounting_status(profile_name).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_unbalanced_journals(state: State<'_, AppState>, profile_name: String, page_size: i32, page_token: String, currency: String) -> Result<serde_json::Value, String> {
  let request = ListUnbalancedJournalsRequest { profile_name, page_size, page_token, currency };
  let response = client(&state)?.list_unbalanced_journals(request).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn configure_accounting_period(state: State<'_, AppState>, profile_name: String, period_start: String, previous_period_id: Option<String>, period_type: i32, period_end: String) -> Result<serde_json::Value, String> {
  let previous_period_id = previous_period_id.as_deref().map(|id| positive_id(id, "previous period id")).transpose()?;
  let request = ConfigureAccountingPeriodRequest { profile_name, period_start, previous_period_id, period_type, period_end };
  let response = client(&state)?.configure_accounting_period(request).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn close_accounting_period(state: State<'_, AppState>, period_id: String, revaluation_preview: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.close_accounting_period(positive_id(&period_id, "period id")?, revaluation_preview).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn reopen_accounting_period(state: State<'_, AppState>, period_id: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.reopen_accounting_period(positive_id(&period_id, "period id")?).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn approve_profile(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.approve_profile(profile_name).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn get_profile_approval(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.get_profile_approval(profile_name).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_accounting_periods(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.list_accounting_periods(profile_name).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_period_balances(state: State<'_, AppState>, period_id: String, preview_revaluation: bool) -> Result<serde_json::Value, String> {
  let response = client(&state)?.list_period_balances(positive_id(&period_id, "period id")?, preview_revaluation).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn get_trial_balance(state: State<'_, AppState>, period_id: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.get_trial_balance(positive_id(&period_id, "period id")?).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn generate_accounting_transfer(state: State<'_, AppState>, profile_name: String, table_name: String, source_period_id: String, target_period_id: String) -> Result<serde_json::Value, String> {
  let request = GenerateAccountingTransferRequest {
    profile_name,
    table_name,
    source_period_id: positive_id(&source_period_id, "source period id")?,
    target_period_id: positive_id(&target_period_id, "target period id")?,
  };
  let response = client(&state)?.generate_accounting_transfer(request).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn map_opening_balance_account(state: State<'_, AppState>, target_period_id: String, source_account: String, target_account: String) -> Result<serde_json::Value, String> {
  let request = MapOpeningBalanceAccountRequest { target_period_id: positive_id(&target_period_id, "target period id")?, source_account, target_account };
  let response = client(&state)?.map_opening_balance_account(request).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn unmap_opening_balance_account(state: State<'_, AppState>, target_period_id: String, target_account: String) -> Result<serde_json::Value, String> {
  let request = UnmapOpeningBalanceAccountRequest { target_period_id: positive_id(&target_period_id, "target period id")?, target_account };
  let response = client(&state)?.unmap_opening_balance_account(request).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_opening_balance_accounts(state: State<'_, AppState>, target_period_id: String) -> Result<serde_json::Value, String> {
  let response = client(&state)?.list_opening_balance_accounts(positive_id(&target_period_id, "target period id")?).await.map_err(crate::commands::command_error)?;
  json_with_string_ids(response)
}
