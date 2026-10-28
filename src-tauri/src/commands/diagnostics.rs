use crate::state::AppState;
use common::proto::komp_ac::auth::{
    GetInternalErrorRequest, ListInternalErrorsRequest, auth_service_client::AuthServiceClient,
};
use komp_app::transport::authenticated_request;
use tauri::State;

pub(crate) fn log_client_event(message: &str) {
    use std::io::Write;

    let timestamp = jiff::Timestamp::now();
    let line = format!("[{timestamp}] {message}\n");
    eprint!("{line}");
    let result = (|| -> std::io::Result<()> {
        let directory = crate::storage::ensure_state_dir().map_err(std::io::Error::other)?;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(directory.join("client-diagnostics.log"))?;
        file.write_all(line.as_bytes())
    })();
    if let Err(error) = result {
        eprintln!("Could not write client diagnostics: {error}");
    }
}

#[tauri::command]
pub fn log_blueprint_import_stage(stage: String) -> Result<(), String> {
    if !matches!(
        stage.as_str(),
        "opening-picker"
            | "cancelled"
            | "reading-file"
            | "parsing-json"
            | "rendering-preview"
            | "preview-rendered"
            | "failed"
    ) {
        return Err("Invalid blueprint import stage".into());
    }
    log_client_event(&format!("blueprint import: {stage}"));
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
