use crate::commands::command_error;
use crate::state::{AppState, lock_state};
use common::proto::kompress::tables_data::{
    DataMenuLayout, DataMenuState, GetDataMenuRequest, PutDataMenuRequest, RecordChange, RecordChangeKind,
    WatchRecordChangesRequest, record_instant, tables_data_client::TablesDataClient,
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
    Paused { administrator: Option<String>, since: Option<String> },
    Row { table: String, id: String },
    Table { table: String },
    DataMenu { table: String },
}

impl Change {
    fn from_event(message: RecordChange) -> Option<Self> {
        let kind = message.kind();
        let table = message.table_name;
        match (kind, message.row_id) {
            (RecordChangeKind::Resync, None) => Some(Self::Resync),
            (RecordChangeKind::Paused, None) if table.is_empty() => {
                let pause = message.pause.unwrap_or_default();
                Some(Self::Paused {
                    administrator: pause.administrator,
                    since: pause.since.and_then(|time| record_instant(time).ok()).map(|time| time.to_string()),
                })
            }
            (RecordChangeKind::Row, Some(id)) if id > 0 && !table.is_empty() => {
                Some(Self::Row { table, id: id.to_string() })
            }
            (RecordChangeKind::Table, None) if !table.is_empty() => Some(Self::Table { table }),
            (RecordChangeKind::DataMenu, None) if !table.is_empty() => Some(Self::DataMenu { table }),
            _ => None,
        }
    }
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
                // Reconnect and resync if the server sends an invalid scope.
                let Some(change) = Change::from_event(message) else { break };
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

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::tables_data::{SetupPause, record_timestamp};

    #[test]
    fn pause_crosses_the_bridge_with_or_without_an_administrator() {
        let since = "2026-12-29T10:15:30.123456Z";
        for administrator in [Some("Anna".to_string()), None] {
            let change = Change::from_event(RecordChange {
                kind: RecordChangeKind::Paused.into(),
                pause: Some(SetupPause {
                    administrator: administrator.clone(),
                    since: Some(record_timestamp(since.parse().unwrap())),
                }),
                ..Default::default()
            }).unwrap();
            assert_eq!(serde_json::to_value(change).unwrap(), serde_json::json!({
                "kind": "paused", "administrator": administrator, "since": since,
            }));
        }
    }

    #[test]
    fn pause_without_details_still_pauses_but_cannot_name_a_row_or_table() {
        let event = |table: &str, row_id| Change::from_event(RecordChange {
            kind: RecordChangeKind::Paused.into(),
            table_name: table.into(),
            row_id,
            pause: None,
        });
        assert_eq!(serde_json::to_value(event("", None).unwrap()).unwrap(), serde_json::json!({
            "kind": "paused", "administrator": null, "since": null,
        }));
        assert!(event("", Some(1)).is_none());
        assert!(event("Tovar", None).is_none());
    }

    #[test]
    fn row_ids_cross_the_bridge_exactly_and_only_on_row_events() {
        let event = |kind: RecordChangeKind, row_id| Change::from_event(RecordChange {
            kind: kind.into(),
            table_name: "Tovar".into(),
            row_id,
            pause: None,
        });
        let row = event(RecordChangeKind::Row, Some(i64::MAX)).unwrap();
        assert_eq!(serde_json::to_value(row).unwrap()["id"], "9223372036854775807");
        let all = event(RecordChangeKind::Table, None).unwrap();
        assert_eq!(serde_json::to_value(all).unwrap(), serde_json::json!({"kind":"table","table":"Tovar"}));
        assert!(event(RecordChangeKind::Row, None).is_none());
        assert!(event(RecordChangeKind::Row, Some(0)).is_none());
        assert!(event(RecordChangeKind::Table, Some(2)).is_none());
    }
}
