use crate::state::AppState;
use crate::wire::Wire;
use common::proto::kompress::auth::{
    GetInternalErrorRequest, InternalError, ListInternalErrorsRequest, ListInternalErrorsResponse,
    auth_service_client::AuthServiceClient,
};
use kompress_app::transport::authenticated_request;
use tauri::State;

#[tauri::command]
pub fn log_blueprint_import_stage(stage: String) -> Result<(), String> {
    if !matches!(
        stage.as_str(),
        "opening-picker"
            | "cancelled"
            | "reading-file"
            | "rendering-preview"
            | "preview-rendered"
            | "failed"
    ) {
        return Err("Invalid blueprint import stage".into());
    }
    tracing::info!(%stage, "blueprint import");
    Ok(())
}

#[tauri::command]
pub async fn list_internal_errors(
    state: State<'_, AppState>,
    payload: Wire<ListInternalErrorsRequest>,
) -> Result<Wire<ListInternalErrorsResponse>, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        (
            client.channel.clone(),
            client.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let request =
        authenticated_request(Some(&token), payload.0).map_err(crate::commands::command_error)?;
    let response = AuthServiceClient::new(channel)
        .list_internal_errors(request)
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(Wire(response))
}

#[tauri::command]
pub async fn get_internal_error(
    state: State<'_, AppState>,
    reference_id: String,
) -> Result<Wire<InternalError>, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        (
            client.channel.clone(),
            client.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let request = authenticated_request(Some(&token), GetInternalErrorRequest { reference_id })
        .map_err(crate::commands::command_error)?;
    let response = AuthServiceClient::new(channel)
        .get_internal_error(request)
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(Wire(response))
}
