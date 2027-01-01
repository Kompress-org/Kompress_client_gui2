use crate::state::AppState;
use common::proto::kompress::auth::{
    GetInternalErrorRequest, ListInternalErrorsRequest, auth_service_client::AuthServiceClient,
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
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        (
            client.channel.clone(),
            client.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let request: ListInternalErrorsRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let request =
        authenticated_request(Some(&token), request).map_err(crate::commands::command_error)?;
    let response = AuthServiceClient::new(channel)
        .list_internal_errors(request)
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    serde_json::to_value(response).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_internal_error(
    state: State<'_, AppState>,
    reference_id: String,
) -> Result<serde_json::Value, String> {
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
    serde_json::to_value(response).map_err(crate::commands::command_error)
}
