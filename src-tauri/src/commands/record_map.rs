use crate::commands::command_error;
use crate::grpc::GrpcClient;
use crate::state::{AppState, lock_state};
use serde::Serialize;
use tauri::{State, ipc::Response};
use tokio::sync::Semaphore;

// Shared by all panes, including requests that outlive a dismissed map.
static READS: Semaphore = Semaphore::const_new(2);
static PENDING: Semaphore = Semaphore::const_new(8);

async fn read<T: Serialize, F, Fut>(state: &AppState, work: F) -> Result<Response, String>
where
    F: FnOnce(GrpcClient) -> Fut,
    Fut: std::future::Future<Output = anyhow::Result<T>>,
{
    let _slot = PENDING.try_acquire().map_err(command_error)?;
    let client = lock_state(&state.grpc, "connection")?.as_ref().cloned().ok_or("not connected")?;
    let _permit = READS.acquire().await.map_err(command_error)?;
    let reply = work(client).await.map_err(command_error)?;
    record_map::json(reply).map(Response::new).map_err(command_error)
}

#[tauri::command]
pub async fn get_record_map_catalog(state: State<'_, AppState>, profile: String) -> Result<Response, String> {
    read(&state, |client| record_map::catalog(client, profile)).await
}

#[tauri::command]
pub async fn get_record_map_columns(
    state: State<'_, AppState>, profile: String, table: String, metadata_profile: Option<String>,
) -> Result<Response, String> {
    read(&state, |client| record_map::columns(client, profile, table, metadata_profile)).await
}

#[tauri::command]
pub async fn get_record_map_row(
    state: State<'_, AppState>, profile: String, table: String, id: String, fields: Vec<String>,
    version: Option<String>,
) -> Result<Response, String> {
    read(&state, |client| record_map::row(client, profile, table, id, fields, version)).await
}

#[tauri::command]
pub async fn get_record_map_copies(
    state: State<'_, AppState>, profile: String, table: String, id: String, revision: String,
) -> Result<Response, String> {
    read(&state, |client| record_map::copies(client, profile, table, id, revision)).await
}

#[tauri::command]
pub async fn get_record_map_children(
    state: State<'_, AppState>, profile: String, parent_table: String, parent_id: String,
    child_table: String, fields: Vec<String>, offset: u32, link_column: Option<String>,
    cursor: Option<record_map::Cursor>,
) -> Result<Response, String> {
    read(&state, |client| record_map::children(
        client, profile, parent_table, parent_id, child_table, fields, offset, link_column, cursor,
    )).await
}
