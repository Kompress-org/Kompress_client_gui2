use common::proto::kompress::single_entry_accounting::{
    self as api, single_entry_accounting_client::SingleEntryAccountingClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState};

#[tauri::command]
pub async fn single_entry_save_comparatives(
    state: State<'_, AppState>,
    payload: api::SaveComparativesRequest,
) -> Result<api::Comparatives, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_comparatives(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_settings(
    state: State<'_, AppState>,
    payload: api::SaveSettingsRequest,
) -> Result<api::Settings, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_settings(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_get_workspace(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Workspace, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_cash_account(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_category(
    state: State<'_, AppState>,
    payload: api::SaveCategoryRequest,
) -> Result<api::Category, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_category(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_book_class(
    state: State<'_, AppState>,
    payload: api::SaveBookClassRequest,
) -> Result<api::BookClass, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_book_class(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_form_line(
    state: State<'_, AppState>,
    payload: api::SaveFormLineRequest,
) -> Result<api::FormLine, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_form_line(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_revaluation_rule(
    state: State<'_, AppState>,
    payload: api::SaveRevaluationRuleRequest,
) -> Result<api::RevaluationRule, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_revaluation_rule(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_post(
    state: State<'_, AppState>,
    payload: api::PostRequest,
) -> Result<api::Posting, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .post(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_reverse(
    state: State<'_, AppState>,
    payload: api::ReverseRequest,
) -> Result<api::Posting, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .reverse(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_obligation(
    state: State<'_, AppState>,
    payload: api::SaveObligationRequest,
) -> Result<api::Obligation, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_obligation(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_revalue(
    state: State<'_, AppState>,
    payload: api::RevalueRequest,
) -> Result<api::Posting, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .revalue(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_register_item(
    state: State<'_, AppState>,
    payload: api::SaveRegisterItemRequest,
) -> Result<api::RegisterItem, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_register_item(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_get_statements(
    state: State<'_, AppState>,
    payload: api::StatementsRequest,
) -> Result<api::Statements, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    preview: bool,
) -> Result<serde_json::Value, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    if preview {
        let result = service.preview_reopen_period(request).await.map_err(command_error)?;
        return super::record::move_preview_json(result.into_inner());
    }
    let result = service
        .reopen_period(request)
        .await
        .map_err(|status| super::record::record_command_error(status.into()))?;
    serde_json::to_value(result.into_inner()).map_err(command_error)
}

#[tauri::command]
pub async fn single_entry_get_table_workflow(
    state: State<'_, AppState>,
    payload: api::TableWorkflowRequest,
) -> Result<api::TableWorkflow, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_book_summary(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_get_closing_checklist(
    state: State<'_, AppState>,
    payload: api::StatementsRequest,
) -> Result<api::ClosingChecklist, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_closing_checklist(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn single_entry_save_inventory_count(
    state: State<'_, AppState>,
    payload: api::SaveInventoryCountRequest,
) -> Result<api::InventoryCount, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SingleEntryAccountingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_inventory_count(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
