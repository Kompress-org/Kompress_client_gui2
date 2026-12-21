use super::{AppState, State, api, command_error, json_with_string_ids, positive_id, service};

#[tauri::command]
pub async fn einvoicing_sync_delivery(
    state: State<'_, AppState>,
    profile_name: String,
    delivery_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::SyncDeliveryRequest {
        profile_name,
        delivery_id: positive_id(&delivery_id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .sync_delivery(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn einvoicing_get_delivery_evidence(
    state: State<'_, AppState>,
    profile_name: String,
    delivery_id: String,
) -> Result<api::DeliveryEvidence, String> {
    let payload = api::GetDeliveryEvidenceRequest {
        profile_name,
        delivery_id: positive_id(&delivery_id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_delivery_evidence(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
