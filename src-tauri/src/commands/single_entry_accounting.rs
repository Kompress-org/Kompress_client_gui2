use common::proto::komp_ac::single_entry_accounting::{
    self as api, single_entry_accounting_client::SingleEntryAccountingClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState};

#[tauri::command]
pub async fn single_entry_save_comparatives(
    state: State<'_, AppState>,
    payload: api::SaveComparativesRequest,
) -> Result<api::Comparatives, String> {
    let client = state.grpc.lock().unwrap().as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.save_comparatives(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn single_entry_save_settings(
    state: State<'_, AppState>,
    payload: api::SaveSettingsRequest,
) -> Result<api::Settings, String> {
    let client = state.grpc.lock().unwrap().as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.save_settings(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn single_entry_get_workspace(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Workspace, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_workspace(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_open_period(
    state: State<'_, AppState>,
    payload: api::OpenPeriodRequest,
) -> Result<api::Period, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .open_period(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_cash_account(
    state: State<'_, AppState>,
    payload: api::SaveCashAccountRequest,
) -> Result<api::CashAccount, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_cash_account(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_post_entry(
    state: State<'_, AppState>,
    payload: api::PostEntryRequest,
) -> Result<api::JournalEntry, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .post_entry(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_reverse_entry(
    state: State<'_, AppState>,
    payload: api::ReverseEntryRequest,
) -> Result<api::JournalEntry, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .reverse_entry(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_obligation(
    state: State<'_, AppState>,
    payload: api::SaveObligationRequest,
) -> Result<api::Obligation, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_obligation(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_settle_obligation(
    state: State<'_, AppState>,
    payload: api::SettleObligationRequest,
) -> Result<api::JournalEntry, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .settle_obligation(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_revalue_obligation(
    state: State<'_, AppState>,
    payload: api::RevalueObligationRequest,
) -> Result<api::Obligation, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .revalue_obligation(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_register_item(
    state: State<'_, AppState>,
    payload: api::SaveRegisterItemRequest,
) -> Result<api::RegisterItem, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_register_item(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_post_register_movement(
    state: State<'_, AppState>,
    payload: api::PostRegisterMovementRequest,
) -> Result<api::RegisterMovement, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .post_register_movement(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_get_statements(
    state: State<'_, AppState>,
    payload: api::StatementsRequest,
) -> Result<api::Statements, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_statements(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_close_period(
    state: State<'_, AppState>,
    payload: api::ClosePeriodRequest,
) -> Result<api::Statements, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .close_period(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_reopen_period(
    state: State<'_, AppState>,
    payload: api::ReopenPeriodRequest,
) -> Result<api::Period, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .reopen_period(request)
        .await
        .map_err(command_error)?
        .into_inner())
}


#[tauri::command]
pub async fn single_entry_get_table_workflow(
    state: State<'_, AppState>,
    payload: api::TableWorkflowRequest,
) -> Result<api::TableWorkflow, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_table_workflow(request)
        .await
        .map_err(command_error)?
        .into_inner())
}


#[tauri::command]
pub async fn single_entry_save_table_workflow(
    state: State<'_, AppState>,
    payload: api::SaveTableWorkflowRequest,
) -> Result<api::TableWorkflow, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_table_workflow(request)
        .await
        .map_err(command_error)?
        .into_inner())
}


#[tauri::command]
pub async fn single_entry_execute_batch(
    state: State<'_, AppState>,
    payload: api::ExecuteBatchRequest,
) -> Result<api::ExecuteBatchResponse, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .execute_batch(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_get_book_summary(
    state: State<'_, AppState>,
    payload: api::StatementsRequest,
) -> Result<api::BookSummary, String> {
    let client = state.grpc.lock().unwrap().as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.get_book_summary(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn single_entry_get_closing_checklist(
    state: State<'_, AppState>,
    payload: api::StatementsRequest,
) -> Result<api::ClosingChecklist, String> {
    let client = state.grpc.lock().unwrap().as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.get_closing_checklist(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn single_entry_save_inventory_count(
    state: State<'_, AppState>,
    payload: api::SaveInventoryCountRequest,
) -> Result<api::InventoryCount, String> {
    let client = state.grpc.lock().unwrap().as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.save_inventory_count(request).await.map_err(command_error)?.into_inner())
}
