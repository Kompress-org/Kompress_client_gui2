pub mod history;
pub mod invoice;

use super::{
    AppState, SaveOperation, State, actions::connection, parse_record_id, prepare_record,
    refused_save_error,
};
use crate::commands::{command_error, pricing};
use common::proto::kompress::pricing::{PricedProtectedChangeRequest, pricing_client::PricingClient};
use common::proto::kompress::tables_data::{
    self as wire, protected_change_request::Change, protected_change_response::Result as Changed,
    tables_data_client::TablesDataClient,
};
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

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Edit {
    Insert {
        data: Value,
        operation: SaveOperation,
    },
    Update {
        id: String,
        revision: String,
        data: Value,
    },
    Delete {
        id: String,
        revision: String,
    },
}

fn priced_request(
    request: tonic::Request<wire::ProtectedChangeRequest>,
    choices: Vec<pricing::ChoiceInput>,
) -> Result<tonic::Request<PricedProtectedChangeRequest>, String> {
    if !matches!(&request.get_ref().change, Some(Change::Insert(_) | Change::Update(_))) {
        return Err("Only an insert or update can choose a price".into());
    }
    let choices = pricing::choices(choices)?;
    Ok(request.map(|change| PricedProtectedChangeRequest {
        change: Some(change),
        choices,
    }))
}

#[tauri::command]
pub async fn protected_change(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    edit: Edit,
    confirmation: Confirmation,
    pricing_choices: Option<Vec<pricing::ChoiceInput>>,
    review_token: Option<String>,
) -> Result<Value, String> {
    let mut client = connection(&state)?;
    let preview = review_token.as_deref() == Some("");
    let mut operation = None;
    let change = match edit {
        Edit::Update { id, revision, data } => {
            let row =
                prepare_record(&state, &mut client, profile.clone(), table.clone(), data).await?;
            Change::Update(wire::PutTableDataConfirmedRequest {
                update: Some(wire::PutTableDataRequest {
                    profile_name: row.profile_name,
                    table_name: row.table_name,
                    id: parse_record_id(&id)?,
                    expected_revision: parse_record_id(&revision)?,
                    data: row.data,
                }),
                owner_move: review_token.map(|preview_token| wire::OwnerMoveReview {
                    expected_values: Default::default(),
                    preview_token,
                }),
            })
        }
        Edit::Insert {
            data,
            operation: key,
        } => {
            operation = Some(crate::grpc::PostOperation {
                idempotency_key: key.id.parse().map_err(command_error)?,
                created_at: key.created_at.parse().map_err(command_error)?,
            });
            Change::Insert(
                prepare_record(&state, &mut client, profile.clone(), table.clone(), data).await?,
            )
        }
        Edit::Delete { id, revision } => Change::Delete(wire::DeleteTableDataRequest {
            profile_name: profile.clone(),
            table_name: table.clone(),
            record_id: parse_record_id(&id)?,
            expected_revision: parse_record_id(&revision)?,
        }),
    };
    let args = wire::ProtectedChangeRequest {
        change: Some(change),
        confirmation: Some(confirmation.into()),
    };
    let mut request =
        authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    if let Some(operation) = operation {
        operation
            .add_metadata(&mut request)
            .map_err(command_error)?;
    }
    let refused = |status| refused_save_error(&state, &profile, &table, status);
    let result = if let Some(choices) = pricing_choices {
        let mut service = PricingClient::new(client.channel);
        let request = priced_request(request, choices)?;
        if preview {
            let result = service.preview_priced_protected_change(request).await.map_err(refused)?;
            return super::move_preview_json(result.into_inner());
        }
        service.apply_priced_protected_change(request).await
    } else {
        let mut tables = TablesDataClient::new(client.channel);
        if preview {
            let result = tables.preview_protected_change(request).await.map_err(refused)?;
            return super::move_preview_json(result.into_inner());
        }
        tables.apply_protected_change(request).await
    }
    .map_err(refused)?
    .into_inner();
    match result.result {
        Some(Changed::Updated(row)) => super::json_with_string_field(row, "updated_id"),
        Some(Changed::Inserted(row)) => super::json_with_string_field(row, "inserted_id"),
        Some(Changed::Deleted(row)) => super::record_response_json(row),
        None => Err("Missing protected change result".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::pricing::PricingChoiceKind;

    #[test]
    fn priced_changes_keep_confirmation_owner_review_and_insert_metadata() {
        let choice = || serde_json::from_value(json!({
            "binding_id": i64::MAX.to_string(), "kind": PricingChoiceKind::Manual as i32,
            "fingerprint": "a".repeat(64), "reason": "Agreed price",
            "conversion_options": { "module_id": "exchange_rates", "options_json": "{}" }
        })).unwrap();
        for change in [
            Change::Insert(wire::PostTableDataRequest::default()),
            Change::Update(wire::PutTableDataConfirmedRequest {
                update: Some(wire::PutTableDataRequest { id: 8, expected_revision: 3, ..Default::default() }),
                owner_move: Some(wire::OwnerMoveReview { preview_token: "reviewed".into(), ..Default::default() }),
            }),
        ] {
            let args = wire::ProtectedChangeRequest {
                change: Some(change),
                confirmation: Some(wire::ProtectionConfirmation { challenge: "fresh".into(), code: "5FAG".into() }),
            };
            let mut request = tonic::Request::new(args.clone());
            let inserted = matches!(&args.change, Some(Change::Insert(_)));
            if inserted {
                crate::grpc::PostOperation::new().add_metadata(&mut request).unwrap();
            }
            let priced = priced_request(request, vec![choice()]).unwrap();
            assert_eq!(priced.metadata().contains_key("idempotency-key"), inserted);
            assert_eq!(priced.metadata().contains_key("operation-created-at"), inserted);
            let payload = priced.into_inner();
            assert_eq!(payload.change, Some(args));
            assert_eq!(payload.choices, pricing::choices(vec![choice()]).unwrap());
        }
        let delete = wire::ProtectedChangeRequest {
            change: Some(Change::Delete(wire::DeleteTableDataRequest::default())),
            ..Default::default()
        };
        assert!(priced_request(tonic::Request::new(delete), vec![choice()]).is_err());
    }
}
