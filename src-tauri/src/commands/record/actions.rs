use super::{AppState, State, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

pub(super) fn connection(state: &AppState) -> Result<crate::grpc::GrpcClient, String> {
    crate::state::lock_state(&state.grpc, "connection")?.as_ref().cloned()
        .ok_or_else(|| "not connected".to_string())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RecordAction {
    AddManualLock,
    RemoveManualLock,
    Retire,
    Restore,
}

impl TryFrom<i32> for RecordAction {
    type Error = String;

    fn try_from(action: i32) -> Result<Self, String> {
        match wire::RecordAction::try_from(action).map_err(command_error)? {
            wire::RecordAction::AddManualLock => Ok(Self::AddManualLock),
            wire::RecordAction::RemoveManualLock => Ok(Self::RemoveManualLock),
            wire::RecordAction::Retire => Ok(Self::Retire),
            wire::RecordAction::Restore => Ok(Self::Restore),
            wire::RecordAction::Unspecified => Err("Missing record action".into()),
        }
    }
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
    status_json(row)
}

/// The protection of a record in its separate parts, as it was read or as an action left it.
fn status_json(row: wire::RecordStatus) -> Result<Value, String> {
    let state = match wire::RecordLockState::try_from(row.lock_state).map_err(command_error)? {
        wire::RecordLockState::Open => RecordState::Open,
        wire::RecordLockState::Locked => RecordState::Locked,
        wire::RecordLockState::Sealed => RecordState::Sealed,
        wire::RecordLockState::Unspecified if !row.supported => RecordState::Unknown,
        wire::RecordLockState::Unspecified => return Err("Missing record state".into()),
    };
    let delivery = wire::RecordDelivery::try_from(row.delivery_state).map_err(command_error)?;
    let retired = row.retired_at.map(wire::record_instant).transpose()?;
    // The server decides what this person may do. Nothing of it is worked out here again.
    let actions = row.available_actions.into_iter().map(RecordAction::try_from).collect::<Result<Vec<_>, _>>()?;
    let locked = row.locked_columns.into_iter()
        .map(|lock| json!({ "column": lock.column_name, "table": lock.source_table })).collect::<Vec<_>>();
    Ok(json!({
        "supported": row.supported, "dynamic": row.dynamic, "lockState": state,
        "deliveryState": delivery as i32, "deliveryReason": row.delivery_reason,
        "manual": row.manually_locked, "retired": retired.map(|at| at.to_string()), "inherited": row.inherited,
        "ownerTable": row.owner_table, "ownerId": row.owner_id.map(|id| id.to_string()),
        "ownerRetired": row.owner_retired,
        "revision": row.record_revision.to_string(), "lockedColumns": locked, "availableActions": actions,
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
            "id": row.id.to_string(), "revision": row.record_revision.to_string(),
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
    let args = wire::RecordLifecycleActionRequest {
        preview_token: review_token.unwrap_or_default(),
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?, reason,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    if preview {
        let response = match action {
            RecordAction::RemoveManualLock => tables.preview_remove_manual_lock(request).await,
            RecordAction::Restore => tables.preview_restore_record(request).await,
            RecordAction::AddManualLock | RecordAction::Retire => return Err("This action has no preview".into()),
        }.map_err(command_error)?;
        return super::move_preview_json(response.into_inner());
    }
    let status = match action {
        RecordAction::AddManualLock => tables.add_manual_lock(request).await,
        RecordAction::RemoveManualLock => tables.remove_manual_lock(request).await,
        RecordAction::Retire => tables.retire_record(request).await,
        RecordAction::Restore => tables.restore_record(request).await,
    }.map_err(|status| super::record_command_error(status.into()))?;
    status_json(status.into_inner())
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

#[cfg(test)]
mod tests {
    use super::*;

    fn locked_twice() -> wire::RecordStatus {
        wire::RecordStatus {
            supported: true,
            lock_state: wire::RecordLockState::Locked.into(),
            manually_locked: true,
            record_revision: 9_007_199_254_740_993,
            available_actions: vec![wire::RecordAction::RemoveManualLock.into(), wire::RecordAction::Retire.into()],
            ..Default::default()
        }
    }

    #[test]
    fn a_record_can_stay_locked_after_its_manual_lock_is_gone() {
        let before = status_json(locked_twice()).unwrap();
        assert_eq!((&before["lockState"], &before["manual"]), (&json!("locked"), &json!(true)));
        assert_eq!(before["revision"], "9007199254740993");
        assert_eq!(before["availableActions"], json!(["remove_manual_lock", "retire"]));

        let after = status_json(wire::RecordStatus {
            manually_locked: false, available_actions: vec![wire::RecordAction::Retire.into()], ..locked_twice()
        }).unwrap();
        assert_eq!((&after["lockState"], &after["manual"]), (&json!("locked"), &json!(false)));
        assert_eq!(after["availableActions"], json!(["retire"]));
    }

    #[test]
    fn only_known_states_and_actions_cross_the_bridge() {
        let open = status_json(wire::RecordStatus { lock_state: wire::RecordLockState::Open.into(), ..locked_twice() }).unwrap();
        assert_eq!(open["lockState"], "open");
        let missing = wire::RecordStatus { lock_state: 0, ..locked_twice() };
        assert!(status_json(missing.clone()).is_err());
        let unsupported = status_json(wire::RecordStatus { supported: false, available_actions: vec![], ..missing }).unwrap();
        assert_eq!(unsupported["lockState"], "unknown");
        for action in [0, 99] {
            assert!(status_json(wire::RecordStatus { available_actions: vec![action], ..locked_twice() }).is_err());
        }
        for action in [RecordAction::AddManualLock, RecordAction::RemoveManualLock, RecordAction::Retire, RecordAction::Restore] {
            assert_eq!(serde_json::from_value::<RecordAction>(json!(action)).unwrap(), action);
        }
        assert!(serde_json::from_value::<RecordAction>(json!("unlock")).is_err());
    }
}
