use crate::{commands::command_error, state::AppState};
use common::proto::kompress::efaktura_workflow::{self as api, workflow_client::WorkflowClient};
use tauri::State;

fn request<T>(
    state: &State<'_, AppState>,
    payload: T,
) -> Result<(WorkflowClient<tonic::transport::Channel>, tonic::Request<T>), String> {
    let guard = crate::state::lock_state(&state.grpc, "connection")?;
    let c = guard.as_ref().ok_or("not connected")?;
    let request = kompress_app::transport::authenticated_request(c.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok((WorkflowClient::new(c.channel.clone()), request))
}
#[tauri::command]
pub async fn workflow_settings(
    state: State<'_, AppState>,
    payload: api::Profile,
) -> Result<api::SettingsReply, String> {
    let (mut c, r) = request(&state, payload)?;
    Ok(c.settings(r).await.map_err(command_error)?.into_inner())
}
#[tauri::command]
pub async fn workflow_configure(
    state: State<'_, AppState>,
    payload: api::Configuration,
) -> Result<api::SettingsReply, String> {
    let (mut c, r) = request(&state, payload)?;
    Ok(c.configure(r).await.map_err(command_error)?.into_inner())
}
#[tauri::command]
pub async fn workflow_run(
    state: State<'_, AppState>,
    payload: api::Request,
) -> Result<api::Result, String> {
    let (mut c, r) = request(&state, payload)?;
    Ok(c.run(r).await.map_err(command_error)?.into_inner())
}
