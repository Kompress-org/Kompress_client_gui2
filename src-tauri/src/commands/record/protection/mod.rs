pub mod history;
pub mod invoice;

use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
pub struct Record {
    profile: String,
    table: String,
    id: String,
}

impl Record {
    fn wire(self) -> Result<wire::ProtectedRecord, String> {
        Ok(wire::ProtectedRecord {
            profile_name: self.profile,
            table_name: self.table,
            id: parse_record_id(&self.id)?,
        })
    }
}

fn target(row: wire::ProtectedRecord) -> Value {
    json!({"profile": row.profile_name, "table": row.table_name, "id": row.id.to_string()})
}

pub(crate) fn refusal(status: &tonic::Status) -> Option<(&str, Value)> {
    use common::grpc_error::{
        ERROR_REASON_METADATA_KEY, PROTECTION_STALE_REASON, RECORD_PROTECTED_REASON,
        protected_record,
    };
    let reason = status
        .metadata()
        .get(ERROR_REASON_METADATA_KEY)?
        .to_str()
        .ok()?;
    match reason {
        RECORD_PROTECTED_REASON | PROTECTION_STALE_REASON => {
            Some((reason, protected_record(status).map(target).unwrap_or(Value::Null)))
        }
        _ => None,
    }
}

fn outcome(raw: i32) -> Result<i32, String> {
    match wire::ProtectionOutcome::try_from(raw).map_err(command_error)? {
        wire::ProtectionOutcome::Unspecified => Err("Missing protection outcome".into()),
        value => Ok(value as i32),
    }
}

pub(super) fn reasons(rows: Vec<wire::ProtectionReason>) -> Result<Vec<Value>, String> {
    rows.into_iter().map(|row| {
        let cause = wire::ProtectionCause::try_from(row.cause).map_err(command_error)?;
        let at = row.protected_at.map(wire::record_instant).transpose()?;
        Ok(json!({
            "cause": cause as i32, "outcome": outcome(row.outcome)?, "columns": row.columns,
            "coversLines": row.covers_lines, "wholeRecord": row.whole_record,
            "source": row.source.map(target), "sourceLabel": row.source_label,
            "periodId": row.period_id.map(|id| id.to_string()),
            "periodStart": row.period_start, "periodEnd": row.period_end,
            "owner": row.owner.map(target), "protectedAt": at.map(|time| time.to_string()),
            "protectedBy": row.protected_by, "note": row.note, "sourceReplaces": row.source_replaces,
        }))
    }).collect()
}

#[tauri::command]
pub async fn review_record_protection(
    state: State<'_, AppState>,
    record: Record,
    revision: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::RecordProtectionRequest {
        record: Some(record.wire()?),
        expected_revision: parse_record_id(&revision)?,
    };
    let request =
        authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let result = TablesDataClient::new(client.channel)
        .review_record_protection(request)
        .await
        .map_err(command_error)?
        .into_inner();
    Ok(json!({
        "reasons": reasons(result.reasons)?,
        "confirmation": result.confirmation.map(|c| json!({"challenge": c.challenge, "code": c.code})),
    }))
}

#[derive(Deserialize)]
pub struct Confirmation {
    challenge: String,
    code: String,
}

impl From<Confirmation> for wire::ProtectionConfirmation {
    fn from(value: Confirmation) -> Self {
        Self {
            challenge: value.challenge,
            code: value.code,
        }
    }
}

pub(super) fn unlock_json(unlock: wire::RecordUnlock) -> Result<Value, String> {
    let at = wire::record_instant(unlock.locks_at.ok_or("Missing lock time")?)?;
    Ok(json!({
        "id": unlock.id.to_string(), "record": unlock.record.map(target),
        "unlockedBy": unlock.unlocked_by, "byYou": unlock.by_you, "locksAt": at.to_string(),
    }))
}

#[tauri::command]
pub async fn unlock_record(
    state: State<'_, AppState>,
    record: Record,
    revision: String,
    confirmation: Confirmation,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::UnlockRecordRequest {
        record: Some(record.wire()?),
        expected_revision: parse_record_id(&revision)?,
        confirmation: Some(confirmation.into()),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let row = TablesDataClient::new(client.channel)
        .unlock_record(request)
        .await
        .map_err(command_error)?
        .into_inner();
    super::actions::status_json(row)
}

#[tauri::command]
pub async fn relock_record(
    state: State<'_, AppState>,
    unlock_id: String,
) -> Result<(), String> {
    let client = connection(&state)?;
    let args = wire::RelockRecordRequest { unlock_id: parse_record_id(&unlock_id)? };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    TablesDataClient::new(client.channel)
        .relock_record(request)
        .await
        .map_err(command_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protected_refusal_keeps_the_shared_record_and_exact_id() {
        let error = common::grpc_error::with_protected_record(
            tonic::Status::failed_precondition("locked"),
            &wire::ProtectedRecord {
                profile_name: "global".into(), table_name: "Orders".into(), id: i64::MAX,
            },
        );
        let value: Value = serde_json::from_str(&command_error(error)).unwrap();
        assert_eq!(value["kind"], "record-protected");
        assert_eq!(value["record"], json!({"profile":"global","table":"Orders","id":i64::MAX.to_string()}));
    }

    #[test]
    fn an_unlock_keeps_the_exact_id_that_ends_it() {
        let at = "2026-03-01T10:00:00Z".parse::<jiff::Timestamp>().unwrap();
        let value = unlock_json(wire::RecordUnlock {
            id: i64::MAX, by_you: true, locks_at: Some(wire::record_timestamp(at)), ..Default::default()
        }).unwrap();
        assert_eq!(value["id"], i64::MAX.to_string());
        assert_eq!(value["locksAt"], "2026-03-01T10:00:00Z");
        assert!(value["record"].is_null());
    }
}
