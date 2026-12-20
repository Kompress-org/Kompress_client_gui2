use super::{AppState, State, api, command_error, service};

#[tauri::command]
pub async fn einvoicing_get_local_validator_settings(
    state: State<'_, AppState>,
    payload: api::GetLocalValidatorSettingsRequest,
) -> Result<api::LocalValidatorSettings, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_local_validator_settings(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_set_local_validator_settings(
    state: State<'_, AppState>,
    payload: api::SetLocalValidatorSettingsRequest,
) -> Result<api::LocalValidatorSettings, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .set_local_validator_settings(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_test_local_validator(
    state: State<'_, AppState>,
    payload: api::TestLocalValidatorRequest,
) -> Result<api::TestLocalValidatorResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .test_local_validator(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
