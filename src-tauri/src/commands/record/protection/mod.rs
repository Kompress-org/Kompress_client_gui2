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
            "source": row.source.map(target), "sourceLabel": row.source_label,
            "periodId": row.period_id.map(|id| id.to_string()),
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
    columns: Vec<String>,
    new_line: bool,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::RecordProtectionRequest {
        record: Some(record.wire()?),
        expected_revision: parse_record_id(&revision)?,
        columns,
        new_line,
    };
    let request =
        authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let result = TablesDataClient::new(client.channel)
        .review_record_protection(request)
        .await
        .map_err(|status| super::record_command_error(status.into()))?
        .into_inner();
    Ok(json!({
        "outcome": outcome(result.outcome)?, "reasons": reasons(result.reasons)?,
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
