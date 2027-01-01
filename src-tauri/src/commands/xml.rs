//! XML mappings: records exported and imported as XML documents.
use common::proto::kompress::xml::{self as api, xml_client::XmlClient};
use tauri::State;

use crate::{commands::command_error, state::AppState, wire::Wire};

fn service(
    state: &State<'_, AppState>,
) -> Result<(XmlClient<tonic::transport::Channel>, Option<String>), String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let service = XmlClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(16 * 1024 * 1024);
    Ok((service, client.auth_token.clone()))
}

#[tauri::command]
pub async fn xml_list_mappings(
    state: State<'_, AppState>,
    payload: api::ListXmlMappingsRequest,
) -> Result<api::ListXmlMappingsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_xml_mappings(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn xml_get_mapping(
    state: State<'_, AppState>,
    payload: api::GetXmlMappingRequest,
) -> Result<api::XmlMappingDefinition, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_xml_mapping(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn xml_put_mapping(
    state: State<'_, AppState>,
    payload: api::XmlMappingDefinition,
) -> Result<api::XmlMappingDefinition, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .put_xml_mapping(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn xml_delete_mapping(
    state: State<'_, AppState>,
    payload: api::DeleteXmlMappingRequest,
) -> Result<api::DeleteXmlMappingResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .delete_xml_mapping(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn xml_export(
    state: State<'_, AppState>,
    payload: Wire<api::ExportXmlRequest>,
) -> Result<api::ExportXmlResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(service
        .export_xml(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn xml_import(
    state: State<'_, AppState>,
    payload: api::ImportXmlRequest,
) -> Result<Wire<api::ImportXmlResponse>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(Wire(service
        .import_xml(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn xml_create_tables(
    state: State<'_, AppState>,
    payload: api::CreateTablesFromXmlRequest,
) -> Result<Wire<api::CreateTablesFromXmlResponse>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let response = service
        .create_tables_from_xml(request)
        .await
        .map_err(command_error)?;
    state.table_structures.clear();
    Ok(Wire(response.into_inner()))
}

#[tauri::command]
pub async fn xml_list_imports(
    state: State<'_, AppState>,
    payload: Wire<api::ListXmlImportsRequest>,
) -> Result<Wire<api::ListXmlImportsResponse>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(Wire(service
        .list_xml_imports(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn xml_get_import(
    state: State<'_, AppState>,
    payload: Wire<api::GetXmlImportRequest>,
) -> Result<Wire<api::GetXmlImportResponse>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(Wire(service
        .get_xml_import(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn xml_revise_import(
    state: State<'_, AppState>,
    payload: Wire<api::ReviseXmlImportRequest>,
) -> Result<Wire<api::XmlImport>, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.0)
        .map_err(command_error)?;
    Ok(Wire(service
        .revise_xml_import(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}
