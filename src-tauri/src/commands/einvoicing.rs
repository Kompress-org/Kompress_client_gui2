//! Electronic invoices: formats, channels, checks, deliveries and received
//! documents.
use common::proto::kompress::einvoicing::{self as api, einvoicing_client::EinvoicingClient};
use tauri::State;

use crate::{commands::command_error, state::AppState};

fn service(
    state: &State<'_, AppState>,
) -> Result<(EinvoicingClient<tonic::transport::Channel>, Option<String>), String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let service = EinvoicingClient::new(client.channel.clone())
        .max_decoding_message_size(110 * 1024 * 1024)
        .max_encoding_message_size(110 * 1024 * 1024);
    Ok((service, client.auth_token.clone()))
}

#[tauri::command]
pub async fn einvoicing_list_formats(
    state: State<'_, AppState>,
    payload: api::ListFormatsRequest,
) -> Result<api::ListFormatsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_formats(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_channels(
    state: State<'_, AppState>,
    payload: api::ListChannelsRequest,
) -> Result<api::ListChannelsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_channels(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_put_channel(
    state: State<'_, AppState>,
    payload: api::PutChannelRequest,
) -> Result<api::Channel, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .put_channel(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_delete_channel(
    state: State<'_, AppState>,
    payload: api::DeleteChannelRequest,
) -> Result<api::DeleteChannelResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .delete_channel(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_check(
    state: State<'_, AppState>,
    payload: api::CheckDocumentRequest,
) -> Result<api::CheckDocumentResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .check_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_send(
    state: State<'_, AppState>,
    payload: api::SendDocumentRequest,
) -> Result<api::SendDocumentResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .send_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_deliveries(
    state: State<'_, AppState>,
    payload: api::ListDeliveriesRequest,
) -> Result<api::ListDeliveriesResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_deliveries(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_presets(
    state: State<'_, AppState>,
    payload: api::ListPresetsRequest,
) -> Result<api::ListPresetsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_presets(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_test_channel(
    state: State<'_, AppState>,
    payload: api::TestChannelRequest,
) -> Result<api::TestChannelResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .test_channel(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_receive(
    state: State<'_, AppState>,
    payload: api::ReceiveDocumentsRequest,
) -> Result<api::ReceiveDocumentsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .receive_documents(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_received(
    state: State<'_, AppState>,
    payload: api::ListReceivedDocumentsRequest,
) -> Result<api::ListReceivedDocumentsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_received_documents(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_get_received(
    state: State<'_, AppState>,
    payload: api::GetReceivedDocumentRequest,
) -> Result<api::GetReceivedDocumentResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_received_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_providers(
    state: State<'_, AppState>,
    payload: api::ListProvidersRequest,
) -> Result<api::ListProvidersResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_providers(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
