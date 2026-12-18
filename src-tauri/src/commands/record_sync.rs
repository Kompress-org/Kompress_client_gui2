use crate::commands::command_error;
use crate::state::{AppState, lock_state};
use common::proto::kompress::tables_data::{
    DataMenuLayout, DataMenuState, GetDataMenuRequest, PutDataMenuRequest, RecordChangeKind,
    WatchRecordChangesRequest, tables_data_client::TablesDataClient,
};
use kompress_app::transport::authenticated_request;
use tauri::State;
use tonic::transport::Channel;

fn client(state: &AppState) -> Result<(TablesDataClient<Channel>, Option<String>), String> {
    let guard = lock_state(&state.grpc, "connection")?;
    let grpc = guard.as_ref().ok_or("not connected")?;
    Ok((TablesDataClient::new(grpc.channel.clone()), grpc.auth_token.clone()))
}

#[derive(Clone, serde::Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Change {
    Resync,
    Row { table: String, id: String },
    DataMenu { table: String },
}

#[tauri::command]
pub fn watch_record_changes(
    state: State<'_, AppState>,
    profile_name: String,
    events: tauri::ipc::Channel<Option<Change>>,
) -> Result<u32, String> {
    let (mut client, token) = client(&state)?;
    let request = authenticated_request(token.as_deref(), WatchRecordChangesRequest { profile_name })
        .map_err(command_error)?;
    let id = events.id();
    let mut streams = lock_state(&state.record_streams, "record streams")?;
    streams.retain(|_, task| !task.inner().is_finished());
    // Register the cancellation handle before waiting for the server to accept the stream.
    let task = tauri::async_runtime::spawn(async move {
        if let Ok(response) = client.watch_record_changes(request).await {
            let mut stream = response.into_inner();
            while let Ok(Some(message)) = stream.message().await {
                let change = match message.kind() {
                    RecordChangeKind::Resync => Change::Resync,
                    RecordChangeKind::Row => Change::Row {
                        table: message.table_name,
                        id: message.row_id.to_string(),
                    },
                    RecordChangeKind::DataMenu => Change::DataMenu { table: message.table_name },
                    RecordChangeKind::Unspecified => break,
                };
                if events.send(Some(change)).is_err() {
                    return;
                }
            }
        }
        let _ = events.send(None);
    });
    if let Some(previous) = streams.insert(id, task) {
        previous.abort();
    }
    Ok(id)
}

#[tauri::command]
pub fn stop_record_changes(state: State<'_, AppState>, id: u32) -> Result<(), String> {
    if let Some(task) = lock_state(&state.record_streams, "record streams")?.remove(&id) {
        task.abort();
    }
    Ok(())
}

#[derive(serde::Serialize)]
pub struct Menu {
    revision: String,
    layout: Option<DataMenuLayout>,
}

impl From<DataMenuState> for Menu {
    fn from(state: DataMenuState) -> Self {
        Self { revision: state.revision.to_string(), layout: state.layout }
    }
}

#[tauri::command]
pub async fn get_data_menu(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<Menu, String> {
    let (mut client, token) = client(&state)?;
    let request = authenticated_request(token.as_deref(), GetDataMenuRequest { profile_name, table_name })
        .map_err(command_error)?;
    Ok(client.get_data_menu(request).await.map_err(command_error)?.into_inner().into())
}

#[tauri::command]
pub async fn put_data_menu(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    expected_revision: String,
    layout: Option<DataMenuLayout>,
) -> Result<Option<Menu>, String> {
    let (mut client, token) = client(&state)?;
    let request = authenticated_request(token.as_deref(), PutDataMenuRequest {
        profile_name,
        table_name,
        expected_revision: expected_revision.parse().map_err(command_error)?,
        layout,
    }).map_err(command_error)?;
    match client.put_data_menu(request).await {
        Ok(response) => Ok(Some(response.into_inner().into())),
        Err(status) if status.code() == tonic::Code::Aborted => Ok(None),
        Err(status) => Err(command_error(status)),
    }
}
