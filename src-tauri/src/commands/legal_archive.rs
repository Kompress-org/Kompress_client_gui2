//! Legal archive: immutable records stored on request.
use common::proto::kompress::legal_archive::{self as api, legal_archive_client::LegalArchiveClient};
use tauri::State;

use crate::{commands::command_error, state::AppState};

fn service(
    state: &State<'_, AppState>,
) -> Result<(LegalArchiveClient<tonic::transport::Channel>, Option<String>), String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let service = LegalArchiveClient::new(client.channel.clone())
        .max_decoding_message_size(110 * 1024 * 1024)
        .max_encoding_message_size(110 * 1024 * 1024);
    Ok((service, client.auth_token.clone()))
}

#[tauri::command]
pub async fn legal_archive_store_file(
    state: State<'_, AppState>,
    payload: api::StoreFileRequest,
) -> Result<api::Entry, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .store_file(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn legal_archive_store_document(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: String,
    expected_version_number: i32,
    rendered_output: Vec<u8>,
    renderer_version: String,
) -> Result<api::Entry, String> {
    let payload = api::StoreDocumentRequest {
        profile_name,
        document_id: document_id.parse::<i64>().map_err(command_error)?,
        expected_version_number,
        rendered_output,
        renderer_version,
        ..Default::default()
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .store_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn legal_archive_store_xml(
    state: State<'_, AppState>,
    payload: api::StoreXmlRequest,
) -> Result<api::Entry, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .store_xml(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn legal_archive_get(
    state: State<'_, AppState>,
    payload: api::GetEntryRequest,
) -> Result<api::Entry, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_entry(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn legal_archive_list(
    state: State<'_, AppState>,
    payload: api::ListEntriesRequest,
) -> Result<api::ListEntriesResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_entries(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn legal_archive_verify_chain(
    state: State<'_, AppState>,
    payload: api::VerifyChainRequest,
) -> Result<api::VerifyChainResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .verify_chain(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
