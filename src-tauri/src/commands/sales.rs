use crate::{commands::command_error, state::AppState};
use common::proto::komp_ac::sales::{self as api, sales_client::SalesClient};
use tauri::State;

#[tauri::command]
pub async fn sales_setup(
    state: State<'_, AppState>,
    payload: api::SetupRequest,
) -> Result<api::Setup, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_setup(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_save_binding(
    state: State<'_, AppState>,
    payload: api::SaveBindingRequest,
) -> Result<api::Binding, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_binding(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn sales_remove_binding(
    state: State<'_, AppState>,
    payload: api::RemoveBindingRequest,
) -> Result<api::Setup, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = SalesClient::new(client.channel.clone());
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .remove_binding(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
