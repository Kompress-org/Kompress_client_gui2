use crate::{commands::command_error, state::AppState};
use common::proto::komp_ac::eshop::{self as api, eshop_client::EshopClient};
use tauri::State;

#[tauri::command]
pub async fn eshop_get_workspace(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Workspace, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_workspace(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_connect(
    state: State<'_, AppState>,
    payload: api::ConnectRequest,
) -> Result<api::Workspace, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .configure_connection(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_save_binding(
    state: State<'_, AppState>,
    payload: api::SaveBindingRequest,
) -> Result<api::Workspace, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .save_binding(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_create_tables(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::Workspace, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .create_tables(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_synchronize(
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<api::SyncResult, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .synchronize(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_refresh_table(
    state: State<'_, AppState>,
    payload: api::RefreshTableRequest,
) -> Result<api::RefreshTableResult, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .refresh_table(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

/// The one running status subscription; a new one replaces it.
static WATCH: std::sync::Mutex<Option<tokio::task::AbortHandle>> = std::sync::Mutex::new(None);

/// Forward background-sending results for a profile as `eshop-sync` window
/// events. When the server ends the stream, `eshop-sync-ended` lets the page
/// subscribe again.
#[tauri::command]
pub async fn eshop_watch_sync(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    payload: api::WorkspaceRequest,
) -> Result<(), String> {
    use tauri::Emitter;
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    let mut stream = service
        .watch_sync(request)
        .await
        .map_err(command_error)?
        .into_inner();
    let task = tokio::spawn(async move {
        while let Ok(Some(status)) = stream.message().await {
            let _ = app.emit("eshop-sync", status);
        }
        let _ = app.emit("eshop-sync-ended", ());
    });
    if let Some(previous) = WATCH
        .lock()
        .map_err(|_| "Watch lock unavailable".to_string())?
        .replace(task.abort_handle())
    {
        previous.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn eshop_publish(
    state: State<'_, AppState>,
    payload: api::PublishRequest,
) -> Result<api::SyncResult, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .publish(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_resolve(
    state: State<'_, AppState>,
    payload: api::ResolveRequest,
) -> Result<api::SyncResult, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .resolve(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_upload_image(
    state: State<'_, AppState>,
    payload: api::UploadImageRequest,
) -> Result<api::UploadImageResponse, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .upload_image(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn eshop_order_action(
    state: State<'_, AppState>,
    payload: api::OrderActionRequest,
) -> Result<api::SyncResult, String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let mut service = EshopClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024)
        .max_encoding_message_size(11 * 1024 * 1024);
    let request = komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .order_action(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
