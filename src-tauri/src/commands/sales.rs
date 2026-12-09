use crate::{commands::command_error, state::AppState};
use common::proto::kompress::sales::{self as api, sales_client::SalesClient};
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
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_setup(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
