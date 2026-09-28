use crate::{commands::command_error, state::AppState};
use common::proto::komp_ac::sales::{self as api, sales_client::SalesClient};
use tauri::State;

#[tauri::command]
pub async fn sales_workspace(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Workspace, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_workspace(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_save_settings(
    state: State<'_, AppState>,
    payload: api::SaveSettingsRequest,
) -> Result<api::Settings, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_settings(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_save_quote(
    state: State<'_, AppState>,
    payload: api::SaveQuoteRequest,
) -> Result<api::Sale, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_quote(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_act(
    state: State<'_, AppState>,
    payload: api::ActionRequest,
) -> Result<api::Sale, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .act(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_get(
    state: State<'_, AppState>,
    payload: api::GetSaleRequest,
) -> Result<api::Sale, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_sale(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_choices(
    state: State<'_, AppState>,
    payload: api::ChoicesRequest,
) -> Result<api::Choices, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_choices(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_price(
    state: State<'_, AppState>,
    payload: api::PriceRequest,
) -> Result<api::PriceSuggestion, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .preview_price(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_document(
    state: State<'_, AppState>,
    payload: api::GetSaleRequest,
) -> Result<api::DocumentPreview, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .preview_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_available(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Availability, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(4 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_availability(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
