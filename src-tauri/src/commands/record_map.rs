use crate::commands::command_error;
use crate::grpc::GrpcClient;
use crate::state::{AppState, lock_state};
use serde::Serialize;
use tauri::{State, ipc::Response};
use tokio::sync::Semaphore;

// Count concurrent RPCs, including pairs in join!, across all open or dismissed maps.
static READS: Semaphore = Semaphore::const_new(2);
static PENDING: Semaphore = Semaphore::const_new(8);

async fn read<T: Serialize, F, Fut>(state: &AppState, permits: u32, work: F) -> Result<Response, String>
where
    F: FnOnce(GrpcClient) -> Fut,
    Fut: std::future::Future<Output = anyhow::Result<T>>,
{
    let _slot = PENDING.try_acquire().map_err(command_error)?;
    let connected = || lock_state(&state.grpc, "connection")?.as_ref().cloned().ok_or_else(|| "not connected".to_string());
    let scope = state.session_scope(&connected()?)?;
    let _permit = READS.acquire_many(permits).await.map_err(command_error)?;
    let client = connected()?;
    if state.session_scope(&client)? != scope {
        return Err("Record map session changed".into());
    }
    let reply = work(client).await;
    if state.session_scope(&connected()?)? != scope {
        return Err("Record map session changed".into());
    }
    record_map::json(reply.map_err(command_error)?).map(Response::new).map_err(command_error)
}

#[tauri::command]
pub async fn get_record_map_catalog(state: State<'_, AppState>, profile: String) -> Result<Response, String> {
    read(&state, 2, |client| record_map::catalog(client, profile)).await
}

#[tauri::command]
pub async fn get_record_map_columns(
    state: State<'_, AppState>, profile: String, table: String, metadata_profile: Option<String>,
) -> Result<Response, String> {
    read(&state, 2, |client| record_map::columns(client, profile, table, metadata_profile)).await
}

#[tauri::command]
pub async fn get_record_map_row(
    state: State<'_, AppState>, profile: String, table: String, id: String, fields: Vec<String>,
    version: Option<String>,
) -> Result<Response, String> {
    read(&state, 1, |client| record_map::row(client, profile, table, id, fields, version)).await
}

#[tauri::command]
pub async fn get_record_map_copies(
    state: State<'_, AppState>, profile: String, table: String, id: String, revision: String,
) -> Result<Response, String> {
    read(&state, 1, |client| record_map::copies(client, profile, table, id, revision)).await
}

#[tauri::command]
pub async fn get_record_map_children(
    state: State<'_, AppState>, profile: String, parent_table: String, parent_id: String,
    child_table: String, fields: Vec<String>, offset: u32, link_column: Option<String>,
    cursor: Option<record_map::Cursor>,
) -> Result<Response, String> {
    let permits = if cursor.is_some() { 2 } else { 1 };
    read(&state, permits, |client| record_map::children(
        client, profile, parent_table, parent_id, child_table, fields, offset, link_column, cursor,
    )).await
}
