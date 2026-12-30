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
    Retire,
    Restore,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
enum RecordState {
    Open,
    Locked,
    Sealed,
    Unknown,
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
    let state = match wire::RowFreezeState::try_from(row.freeze_state).map_err(command_error)? {
        wire::RowFreezeState::Open => RecordState::Open,
        wire::RowFreezeState::Frozen => RecordState::Locked,
        wire::RowFreezeState::Sealed => RecordState::Sealed,
        wire::RowFreezeState::Unspecified if !row.supported => RecordState::Unknown,
        wire::RowFreezeState::Unspecified => return Err("Missing record state".into()),
    };
    let delivery = wire::RecordDelivery::try_from(row.delivery_state).map_err(command_error)?;
    let retired = row.retired_at.map(wire::record_instant).transpose()?;
    Ok(json!({
        "supported": row.supported, "dynamic": row.dynamic, "state": state,
        "deliveryState": delivery as i32, "deliveryReason": row.delivery_reason,
        "manual": row.manually_locked, "retired": retired.map(|at| at.to_string()), "inherited": row.inherited,
        "ownerTable": row.owner_table, "ownerId": row.owner_id.map(|id| id.to_string()),
        "ownerRetired": row.owner_retired,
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
    let rows = page.rows.into_iter().map(|row| {
        let at = wire::record_instant(row.retired_at.ok_or("Missing retirement timestamp")?)?;
        Ok(json!({
            "id": row.id.to_string(), "revision": row.row_revision.to_string(),
            "at": at.to_string(), "label": row.label, "sealed": row.sealed,
            "ownerRetired": row.owner_retired,
        }))
    }).collect::<Result<Vec<_>, String>>()?;
    Ok(json!({ "rows": rows, "more": page.has_more }))
}

#[tauri::command]
pub async fn change_record_status(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    revision: String, action: RecordAction, reason: String, review_token: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let mut tables = TablesDataClient::new(client.channel.clone());
    let preview = review_token.as_deref() == Some("");
    let args = wire::RowLifecycleActionRequest {
        preview_token: review_token.unwrap_or_default(),
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?, reason,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    if preview {
        let response = match action {
            RecordAction::Unlock => tables.preview_unfreeze_row(request).await,
            RecordAction::Restore => tables.preview_unretire_row(request).await,
            _ => return Err("Invalid unlock action".into()),
        }.map_err(command_error)?;
        return super::move_preview_json(response.into_inner());
    }
    match action {
        RecordAction::Lock => tables.freeze_row(request).await,
        RecordAction::Unlock => tables.unfreeze_row(request).await,
        RecordAction::Retire => tables.retire_row(request).await,
        RecordAction::Restore => tables.unretire_row(request).await,
    }.map_err(|status| super::record_command_error(status.into()))?;
    Ok(json!(true))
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

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopiedOrigin {
    column: String,
    expected_revision: String,
}

impl TryFrom<CopiedOrigin> for wire::CopiedFieldOrigin {
    type Error = String;

    fn try_from(origin: CopiedOrigin) -> Result<Self, Self::Error> {
        Ok(Self {
            column: origin.column,
            expected_revision: parse_record_id(&origin.expected_revision)?,
        })
    }
}

pub(super) fn ledger_movements(items: Vec<wire::LedgerMovement>) -> Result<Vec<Value>, String> {
    items.into_iter().map(|movement| {
        let created = movement.created_at.map(wire::record_instant).transpose()?;
        if movement.entry_id.is_some() != created.is_some() {
            return Err("Invalid ledger movement timestamp".to_owned());
        }
        Ok(json!({
            "column": movement.column, "entryId": movement.entry_id.map(|id| id.to_string()),
            "balance": super::cell_json(movement.balance.as_ref()), "unit": movement.unit,
            "added": super::cell_json(movement.added.as_ref()),
            "subtracted": super::cell_json(movement.subtracted.as_ref()),
            "createdAt": created.map(|at| at.to_string()),
            "corrects": movement.corrects.map(|id| id.to_string()),
        }))
    }).collect()
}

#[tauri::command]
pub async fn get_ledger_position(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    version: String, path: Vec<String>, copied: Option<CopiedOrigin>,
    source_path_ids: Vec<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::LedgerPositionRequest {
        origin: Some(wire::GetTableDataVersionRequest {
            profile_name: profile, table_name: table,
            id: parse_record_id(&id)?, version: parse_record_id(&version)?,
        }),
        path, copied: copied.map(wire::CopiedFieldOrigin::try_from).transpose()?,
        source_path_ids: source_path_ids.iter().map(|id| parse_record_id(id)).collect::<Result<_, _>>()?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let position = TablesDataClient::new(client.channel.clone()).get_ledger_position(request)
        .await.map_err(command_error)?.into_inner();
    if position.row_id == 0 { return Ok(Value::Null) }
    let movements = ledger_movements(position.movements)?;
    let pinned = position.pinned_values.iter().map(|(key, field)| {
        let kind = super::field_kind(field.field_type)?;
        let value = field.value.as_ref().filter(|cell| cell.kind.is_some())
            .ok_or("Missing pinned value")?;
        Ok((key.to_string(), json!({
            "fieldType": kind, "value": super::cell_json(Some(value)),
        })))
    }).collect::<Result<serde_json::Map<_, _>, String>>()?;
    Ok(json!({
        "table": position.table_name, "id": position.row_id.to_string(),
        "version": position.row_version.to_string(), "pinned": pinned,
        "movements": movements,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copied_position_keeps_the_reviewed_revision_exact() {
        let origin: CopiedOrigin = serde_json::from_value(json!({
            "column": "Quantity", "expectedRevision": i64::MAX.to_string(),
        })).unwrap();
        let selection = wire::CopiedFieldOrigin::try_from(origin).unwrap();
        assert_eq!(selection.expected_revision, i64::MAX);
        assert!(serde_json::from_value::<CopiedOrigin>(json!({
            "column": "Quantity", "expectedRevision": i64::MAX,
        })).is_err());
    }
}
