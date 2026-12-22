use crate::{commands::command_error, state::AppState};
use common::proto::kompress::vat::{self as api, vat_client::VatClient};
use tauri::State;

fn client(state: &AppState) -> Result<crate::grpc::GrpcClient, String> {
    crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".into())
}

#[tauri::command]
pub async fn vat_setup(
    state: State<'_, AppState>,
    payload: api::Profile,
) -> Result<api::Setup, String> {
    let client = client(&state)?;
    let request =
        kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
            .map_err(command_error)?;
    Ok(VatClient::new(client.channel.clone())
        .get_vat_setup(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn vat_breakdown(
    state: State<'_, AppState>,
    profile_name: String,
    header: String,
    record_id: String,
) -> Result<api::Breakdown, String> {
    let client = client(&state)?;
    let payload = api::BreakdownRequest {
        profile_name,
        header,
        record_id: super::documents::positive_id(&record_id)?,
    };
    let request =
        kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
            .map_err(command_error)?;
    Ok(VatClient::new(client.channel.clone())
        .get_vat_breakdown(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn enable_vat(
    state: State<'_, AppState>,
    payload: api::EnableRequest,
) -> Result<api::Result, String> {
    let client = client(&state)?;
    let request =
        kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
            .map_err(command_error)?;
    Ok(VatClient::new(client.channel.clone())
        .enable_vat(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn disable_vat(
    state: State<'_, AppState>,
    payload: api::DisableRequest,
) -> Result<(), String> {
    let client = client(&state)?;
    let request =
        kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
            .map_err(command_error)?;
    VatClient::new(client.channel.clone())
        .disable_vat(request)
        .await
        .map_err(command_error)?;
    Ok(())
}
