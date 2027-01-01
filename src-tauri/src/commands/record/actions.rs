use super::{AppState, State, parse_record_id, review::{Reviewable, cell, each}};
use crate::{commands::command_error, wire::{Number, Wire}};
use common::proto::kompress::common::cell_value::Kind;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;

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
pub enum RecordState {
    Open,
    Locked,
    Sealed,
    Unknown,
}

#[tauri::command]
pub async fn record_status(
    state: State<'_, AppState>, profile: String, table: String, id: String,
) -> Result<RecordStatus, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let row = TablesDataClient::new(client.channel.clone()).get_record_status(request)
        .await.map_err(command_error)?.into_inner();
    row.try_into()
}

/// A column another record fills in. `table` is empty when this person may not read it.
#[derive(serde::Serialize)]
pub struct LockedColumn {
    column: String,
    table: String,
}

/// The protection of a record in its separate parts, as it was read or as an action left it.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordStatus {
    supported: bool,
    dynamic: bool,
    /// The strongest lock on the record itself. An open record can still have locked columns or a locked owner.
    lock_state: RecordState,
    delivery_state: Number<wire::RecordDelivery>,
    delivery_reason: String,
    /// A person holds one of the locks. Others can protect the record without it.
    manual: bool,
    retired: Option<String>,
    inherited: bool,
    owner_table: Option<String>,
    owner_id: Wire<Option<i64>>,
    owner_retired: bool,
    revision: Wire<i64>,
    locked_columns: Vec<LockedColumn>,
    /// What this person may do now. The server decides it from everything above.
    available_actions: Vec<RecordAction>,
}

impl TryFrom<wire::RecordStatus> for RecordStatus {
    type Error = String;

    fn try_from(row: wire::RecordStatus) -> Result<Self, String> {
        let lock_state = match wire::RecordLockState::try_from(row.lock_state).map_err(command_error)? {
            wire::RecordLockState::Open => RecordState::Open,
            wire::RecordLockState::Locked => RecordState::Locked,
            wire::RecordLockState::Sealed => RecordState::Sealed,
            wire::RecordLockState::Unspecified if !row.supported => RecordState::Unknown,
            wire::RecordLockState::Unspecified => return Err("Missing record state".into()),
        };
        let delivery = wire::RecordDelivery::try_from(row.delivery_state).map_err(command_error)?;
        let retired = row.retired_at.map(wire::record_instant).transpose()?;
        let locked_columns = row.locked_columns.into_iter()
            .map(|lock| LockedColumn { column: lock.column_name, table: lock.source_table }).collect();
        // The server decides what this person may do. Nothing of it is worked out here again.
        let available_actions = each(row.available_actions)?;
        Ok(Self {
            supported: row.supported,
            dynamic: row.dynamic,
            lock_state,
            delivery_state: Number(delivery),
            delivery_reason: row.delivery_reason,
            manual: row.manually_locked,
            retired: retired.map(|at| at.to_string()),
            inherited: row.inherited,
            owner_table: row.owner_table,
            owner_id: Wire(row.owner_id),
            owner_retired: row.owner_retired,
            revision: Wire(row.record_revision),
            locked_columns,
            available_actions,
        })
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RetiredRecord {
    id: Wire<i64>,
    revision: Wire<i64>,
    at: String,
    label: Vec<String>,
    sealed: bool,
    owner_retired: bool,
}

impl TryFrom<wire::RetiredRecord> for RetiredRecord {
    type Error = String;

    fn try_from(row: wire::RetiredRecord) -> Result<Self, String> {
        let at = wire::record_instant(row.retired_at.ok_or("Missing retirement timestamp")?)?;
        Ok(Self {
            id: Wire(row.id),
            revision: Wire(row.record_revision),
            at: at.to_string(),
            label: row.label,
            sealed: row.sealed,
            owner_retired: row.owner_retired,
        })
    }
}

#[derive(serde::Serialize)]
pub struct RetiredRecords {
    rows: Vec<RetiredRecord>,
    more: bool,
}

#[tauri::command]
pub async fn list_retired_records(
    state: State<'_, AppState>, profile: String, table: String, after: Option<String>,
) -> Result<RetiredRecords, String> {
    let client = connection(&state)?;
    let args = wire::RetiredRecordsRequest {
        profile_name: profile, table_name: table,
        after_id: after.as_deref().map(parse_record_id).transpose()?.unwrap_or(0),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let page = TablesDataClient::new(client.channel.clone()).list_retired_records(request)
        .await.map_err(command_error)?.into_inner();
    Ok(RetiredRecords { rows: each(page.rows)?, more: page.has_more })
}

#[tauri::command]
pub async fn change_record_status(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    revision: String, action: RecordAction, reason: String, review_token: Option<String>,
) -> Result<Reviewable<RecordStatus>, String> {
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
        return Reviewable::preview(response.into_inner());
    }
    let status = match action {
        RecordAction::AddManualLock => tables.add_manual_lock(request).await,
        RecordAction::RemoveManualLock => tables.remove_manual_lock(request).await,
        RecordAction::Retire => tables.retire_record(request).await,
        RecordAction::Restore => tables.restore_record(request).await,
    }.map_err(|status| super::record_command_error(status.into()))?;
    status.into_inner().try_into().map(Reviewable::Done)
}

/// Records of one table that belong to the record, a page of them.
#[derive(serde::Serialize)]
pub struct BlockerGroup {
    table: String,
    count: i64,
    more: bool,
    ids: Wire<Vec<i64>>,
}

#[derive(serde::Serialize)]
pub struct DeletionBlockers {
    groups: Vec<BlockerGroup>,
    /// Some of them are in a table this person may not read.
    restricted: bool,
}

#[tauri::command]
pub async fn list_deletion_blockers(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    child: Option<String>, after: Option<String>,
) -> Result<DeletionBlockers, String> {
    let client = connection(&state)?;
    let args = wire::DeletionBlockersRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        child_table: child, after_id: after.as_deref().map(parse_record_id).transpose()?.unwrap_or(0),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let result = TablesDataClient::new(client.channel.clone()).list_deletion_blockers(request)
        .await.map_err(command_error)?.into_inner();
    let groups = result.groups.into_iter().map(|group| BlockerGroup {
        table: group.table_name, count: group.count, more: group.has_more, ids: Wire(group.ids),
    }).collect();
    Ok(DeletionBlockers { groups, restricted: result.restricted })
}

/// The last entry of a ledger column. One without an entry has neither a day nor an identity.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerMovement {
    column: String,
    entry_id: Wire<Option<i64>>,
    balance: Option<Wire<Kind>>,
    unit: String,
    added: Option<Wire<Kind>>,
    subtracted: Option<Wire<Kind>>,
    created_at: Option<String>,
    corrects: Wire<Option<i64>>,
}

impl TryFrom<wire::LedgerMovement> for LedgerMovement {
    type Error = String;

    fn try_from(movement: wire::LedgerMovement) -> Result<Self, String> {
        let created = movement.created_at.map(wire::record_instant).transpose()?;
        if movement.entry_id.is_some() != created.is_some() {
            return Err("Invalid ledger movement timestamp".to_owned());
        }
        Ok(Self {
            column: movement.column,
            entry_id: Wire(movement.entry_id),
            balance: cell(movement.balance),
            unit: movement.unit,
            added: cell(movement.added),
            subtracted: cell(movement.subtracted),
            created_at: created.map(|at| at.to_string()),
            corrects: Wire(movement.corrects),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    /// The status as the page gets it.
    fn status_json(row: wire::RecordStatus) -> Result<Value, String> {
        RecordStatus::try_from(row).map(|status| serde_json::to_value(status).unwrap())
    }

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
