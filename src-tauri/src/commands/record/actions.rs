use super::{AppState, State, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

pub(super) fn connection(state: &AppState) -> Result<crate::grpc::GrpcClient, String> {
    crate::state::lock_state(&state.grpc, "connection")?.as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RecordAction {
    Lock,
    Unlock,
    Seal,
    Retire,
    Restore,
}

#[tauri::command]
pub async fn record_status(
    state: State<'_, AppState>, profile: String, table: String, id: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let row = TablesDataClient::new(client.channel.clone()).get_record_status(request)
        .await.map_err(command_error)?.into_inner();
    Ok(json!({
        "supported": row.supported, "dynamic": row.dynamic,
        "state": match row.freeze_state() {
            wire::RowFreezeState::Open => "open",
            wire::RowFreezeState::Frozen => "locked",
            wire::RowFreezeState::Sealed => "sealed",
            wire::RowFreezeState::Unspecified => "unknown",
        },
        "manual": row.manually_locked, "retired": row.retired_at, "inherited": row.inherited,
        "ownerTable": row.owner_table, "ownerId": row.owner_id.map(|id| id.to_string()),
        "ownerRetired": row.owner_retired, "ownerColumn": row.owner_link_column,
        "revision": row.row_revision.to_string(),
    }))
}

#[tauri::command]
pub async fn list_retired_records(
    state: State<'_, AppState>, profile: String, table: String, after: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::RetiredRecordsRequest {
        profile_name: profile, table_name: table,
        after_id: after.as_deref().map(parse_record_id).transpose()?.unwrap_or(0),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let page = TablesDataClient::new(client.channel.clone()).list_retired_records(request)
        .await.map_err(command_error)?.into_inner();
    let rows = page.rows.into_iter().map(|row| json!({
        "id": row.id.to_string(), "revision": row.row_revision.to_string(),
        "at": row.retired_at, "label": row.label, "sealed": row.sealed,
    })).collect::<Vec<_>>();
    Ok(json!({ "rows": rows, "more": page.has_more }))
}

#[tauri::command]
pub async fn change_record_status(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    revision: String, action: RecordAction, reason: String,
) -> Result<(), String> {
    let client = connection(&state)?;
    let mut tables = TablesDataClient::new(client.channel.clone());
    let args = wire::RowLifecycleActionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?, reason,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    match action {
        RecordAction::Lock => tables.freeze_row(request).await,
        RecordAction::Unlock => tables.unfreeze_row(request).await,
        RecordAction::Seal => tables.seal_row(request).await,
        RecordAction::Retire => tables.retire_row(request).await,
        RecordAction::Restore => tables.unretire_row(request).await,
    }.map_err(command_error)?;
    Ok(())
}

#[tauri::command]
pub async fn list_deletion_blockers(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    child: Option<String>, after: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::DeletionBlockersRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        child_table: child, after_id: after.as_deref().map(parse_record_id).transpose()?.unwrap_or(0),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let result = TablesDataClient::new(client.channel.clone()).list_deletion_blockers(request)
        .await.map_err(command_error)?.into_inner();
    let groups = result.groups.into_iter().map(|group| json!({
        "table": group.table_name, "count": group.count, "more": group.has_more,
        "ids": group.ids.iter().map(i64::to_string).collect::<Vec<_>>(),
    })).collect::<Vec<_>>();
    Ok(json!({ "groups": groups, "restricted": result.restricted }))
}
