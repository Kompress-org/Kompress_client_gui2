use common::proto::kompress::bank_reconciliation::{
    self as api, bank_reconciliation_client::BankReconciliationClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState};

#[tauri::command]
pub async fn bank_workspace(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Workspace, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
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
pub async fn bank_save_configuration(
    state: State<'_, AppState>,
    mut payload: api::SaveConfigurationRequest,
    opening_balance: String,
) -> Result<api::SaveConfigurationResponse, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let workspace_request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        api::WorkspaceRequest { profile_name: payload.profile_name.clone() },
    ).map_err(command_error)?;
    let workspace = service.get_workspace(workspace_request).await.map_err(command_error)?.into_inner();
    let binding = payload.binding.as_mut().ok_or("Missing bank binding")?;
    let table = workspace.tables.iter().find(|table| table.id == binding.account_table_id)
        .ok_or("Missing bank account table")?;
    let column = table.columns.iter().find(|column| column.id == binding.currency_column_id)
        .ok_or("Missing bank account currency column")?;
    let row = client.get_table_data(
        payload.profile_name.clone(), table.name.clone(),
        binding.account_row_id.parse().map_err(command_error)?,
    ).await.map_err(command_error)?;
    let currency = row.data.get(&column.name).ok_or("Missing bank account currency")?;
    common::iso_money::money_from_strings(currency, opening_balance.trim())?;
    binding.ledger_opening_balance = Some(common::proto::kompress::common::Money {
        amount: opening_balance.trim().to_string(), currency: currency.clone(),
    });
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    preview: bool,
) -> Result<serde_json::Value, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    if preview {
        let result = service.preview_undo_match(request).await.map_err(command_error)?;
        return super::record::move_preview_json(result.into_inner());
    }
    let result = service
        .undo_match(request)
        .await
        .map_err(|status| super::record::record_command_error(status.into()))?;
    serde_json::to_value(result.into_inner()).map_err(command_error)
}

#[tauri::command]
pub async fn bank_reconcile(
    state: State<'_, AppState>,
    payload: api::ReconcileRequest,
) -> Result<api::Reconciliation, String> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = BankReconciliationClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(9 * 1024 * 1024);
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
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
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let row = super::record::prepare_record(&state, &mut client, profile_name.clone(), table_name.clone(), data).await?;
    let operation = kompress_app::transport::PostOperation {
        idempotency_key: operation_id.parse().map_err(command_error)?,
        created_at: operation_created_at.parse().map_err(command_error)?,
    };
    let response = client
        .post_table_data(row.profile_name, row.table_name, row.data, operation)
        .await
        .map_err(|error| {
            super::record::forget_refused_structure(&state, &profile_name, &table_name, &error);
            command_error(error)
        })?;
    Ok(response.inserted_id.to_string())
}
