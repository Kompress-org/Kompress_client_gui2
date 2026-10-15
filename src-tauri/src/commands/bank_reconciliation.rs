use common::proto::komp_ac::bank_reconciliation::{
    self as api, bank_reconciliation_client::BankReconciliationClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState};

#[tauri::command]
pub async fn bank_workspace(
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
    let mut service = BankReconciliationClient::new(client.channel.clone())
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
pub async fn bank_save_configuration(
    state: State<'_, AppState>,
    payload: api::SaveConfigurationRequest,
) -> Result<api::SaveConfigurationResponse, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_configuration(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_preview_import(
    state: State<'_, AppState>,
    payload: api::PreviewImportRequest,
) -> Result<api::ImportPreview, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .preview_import(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_commit_import(
    state: State<'_, AppState>,
    payload: api::CommitImportRequest,
) -> Result<api::ImportResult, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .commit_import(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_statement(
    state: State<'_, AppState>,
    payload: api::StatementRequest,
) -> Result<api::StatementDetail, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_statement(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_source_file(
    state: State<'_, AppState>,
    payload: api::SourceFileRequest,
) -> Result<api::SourceFile, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_source_file(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_suggest_matches(
    state: State<'_, AppState>,
    payload: api::SuggestMatchesRequest,
) -> Result<api::MatchSuggestions, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .suggest_matches(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_confirm_match(
    state: State<'_, AppState>,
    payload: api::ConfirmMatchRequest,
) -> Result<api::Match, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .confirm_match(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_undo_match(
    state: State<'_, AppState>,
    payload: api::UndoMatchRequest,
) -> Result<api::Match, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .undo_match(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_reconcile(
    state: State<'_, AppState>,
    payload: api::ReconcileRequest,
) -> Result<api::Reconciliation, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .reconcile(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_review_account(
    state: State<'_, AppState>,
    payload: api::ReviewAccountRequest,
) -> Result<api::AccountReview, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .review_account(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_resolve_transaction(
    state: State<'_, AppState>,
    payload: api::ResolveTransactionRequest,
) -> Result<api::TransactionResolution, String> {
    let client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .resolve_transaction(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn bank_create_source_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    data: serde_json::Value,
    operation_id: String,
    operation_created_at: String,
) -> Result<String, String> {
    let mut client = state
        .grpc
        .lock()
        .unwrap()
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let row = super::record::prepare_record_for_write(&mut client, profile_name, table_name, data, None).await?;
    let operation = komp_app::transport::PostOperation {
        idempotency_key: operation_id.parse().map_err(command_error)?,
        created_at: operation_created_at.parse().map_err(command_error)?,
    };
    let response = client
        .post_table_data(row.profile_name, row.table_name, row.data, operation)
        .await
        .map_err(command_error)?;
    Ok(response.inserted_id.to_string())
}
