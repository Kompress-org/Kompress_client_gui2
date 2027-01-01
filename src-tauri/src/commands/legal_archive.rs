//! Legal archive: immutable records stored on request.
use common::domain::DocumentId;
use common::proto::kompress::legal_archive::{self as api, legal_archive_client::LegalArchiveClient};
use tauri::State;

use crate::{commands::command_error, state::AppState, wire::Wire};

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

/// A file a person picked. It belongs to no record, so no record ID crosses with its content.
#[derive(serde::Deserialize)]
pub struct PickedFile {
    profile_name: String,
    title: String,
    media_type: String,
    content: Vec<u8>,
    search_text: String,
    metadata_json: String,
    retain_until: String,
}

impl From<PickedFile> for api::StoreFileRequest {
    fn from(file: PickedFile) -> Self {
        Self {
            profile_name: file.profile_name,
            title: file.title,
            media_type: file.media_type,
            content: file.content,
            search_text: file.search_text,
            source: None,
            metadata_json: file.metadata_json,
            retain_until: file.retain_until,
        }
    }
}

#[tauri::command]
pub async fn legal_archive_store_file(
    state: State<'_, AppState>,
    payload: PickedFile,
) -> Result<Wire<api::Entry>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), api::StoreFileRequest::from(payload))
        .map_err(command_error)?;
    Ok(Wire(service
        .store_file(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn legal_archive_store_document(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: DocumentId,
    document_revision: i32,
) -> Result<Wire<api::Entry>, String> {
    let payload = api::StoreDocumentRequest {
        profile_name,
        document_id: document_id.get(),
        document_revision,
        ..Default::default()
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(Wire(service
        .store_document(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn legal_archive_store_xml(
    state: State<'_, AppState>,
    payload: Wire<api::StoreXmlRequest>,
) -> Result<Wire<api::Entry>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(Wire(service
        .store_xml(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn legal_archive_get(
    state: State<'_, AppState>,
    payload: Wire<api::GetEntryRequest>,
) -> Result<Wire<api::Entry>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(Wire(service
        .get_entry(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn legal_archive_list(
    state: State<'_, AppState>,
    payload: Wire<api::ListEntriesRequest>,
) -> Result<Wire<api::ListEntriesResponse>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(Wire(service
        .list_entries(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn legal_archive_verify_chain(
    state: State<'_, AppState>,
    payload: api::VerifyChainRequest,
) -> Result<Wire<api::VerifyChainResponse>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(Wire(service
        .verify_chain(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}
