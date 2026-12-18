use super::{AppState, SaveOperation, State, actions::connection, parse_record_id, prepare_record, refused_save_error};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct DuplicateSource {
    id: String,
    revision: String,
}

#[derive(serde::Deserialize)]
pub struct DuplicateOptions {
    include_posting_children: bool,
    refresh_copied: bool,
}

#[derive(serde::Deserialize)]
pub struct Approval {
    preview_token: String,
    operation: SaveOperation,
}

pub(super) fn movement_json(movement: wire::DuplicateMovement) -> Value {
    json!({
        "table_name": movement.table_name,
        "column": movement.column,
        "target_id": movement.target_id.map(|id| id.to_string()),
        "value": super::cell_json(movement.value.as_ref()),
        "effective_on": movement.effective_on,
    })
}

pub(super) fn value_change_json(change: wire::DuplicateValueChange) -> Value {
    json!({
        "column": change.column,
        "field_type": change.field_type,
        "before": super::cell_json(change.before.as_ref()),
        "after": super::cell_json(change.after.as_ref()),
        "retained_manual": super::cell_json(change.retained_manual.as_ref()),
    })
}

pub(super) fn changes_json(rows: Vec<wire::DuplicateSourceRow>) -> Vec<Value> {
    rows.into_iter().map(|row| json!({
        "table_name": row.table_name,
        "id": row.id.to_string(),
        "movements": row.movements.into_iter().map(movement_json).collect::<Vec<_>>(),
        "underlying_copies": row.underlying_copies.into_iter().map(value_change_json).collect::<Vec<_>>(),
        "changes": row.changes.into_iter().map(value_change_json).collect::<Vec<_>>(),
    })).collect::<Vec<_>>()
}

fn duplicate_response(response: wire::RecordDuplicateResponse) -> Value {
    let rows = changes_json(response.rows);
    json!({
        "preview_token": response.preview_token,
        "can_refresh_copied": response.can_refresh_copied,
        "rows": rows,
        "omitted": response.omitted.into_iter().map(|group| json!({
            "table_name": group.table_name,
            "count": group.count,
        })).collect::<Vec<_>>(),
        "inserted_id": response.new_id.to_string(),
    })
}

#[tauri::command]
pub async fn record_duplicate(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    source: DuplicateSource,
    data: Value,
    options: DuplicateOptions,
    approval: Option<Approval>,
) -> Result<Value, String> {
    let mut client = connection(&state)?;
    // Convert editable inputs with the regular schema. The server computes
    // scripts on each insert after assigning the new owner IDs.
    let row = prepare_record(&state, &mut client, profile_name.clone(), table_name.clone(), data).await?;
    let args = wire::RecordDuplicateRequest {
        profile_name: row.profile_name,
        table_name: row.table_name,
        id: parse_record_id(&source.id)?,
        expected_revision: parse_record_id(&source.revision)?,
        data: row.data,
        refresh_copied: options.refresh_copied,
        include_posting_children: options.include_posting_children,
        preview_token: approval.as_ref().map(|choice| choice.preview_token.clone()).unwrap_or_default(),
    };
    let mut request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let mut tables = TablesDataClient::new(client.channel.clone());
    let response = if let Some(choice) = approval {
        let operation = crate::grpc::PostOperation {
            idempotency_key: choice.operation.id.parse().map_err(command_error)?,
            created_at: choice.operation.created_at.parse().map_err(command_error)?,
        };
        operation.add_metadata(&mut request).map_err(command_error)?;
        tables.duplicate_record(request).await
    } else {
        tables.preview_record_duplicate(request).await
    }.map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?;
    Ok(duplicate_response(response.into_inner()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_and_insert_ids_survive_javascript_round_trip() {
        let response = duplicate_response(wire::RecordDuplicateResponse {
            new_id: i64::MAX,
            can_refresh_copied: true,
            preview_token: "tree".to_owned(),
            omitted: vec![wire::DuplicateOmission { table_name: "receipts".into(), count: 2 }],
            rows: vec![wire::DuplicateSourceRow {
                table_name: "items".to_owned(),
                id: i64::MAX - 1,
                movements: vec![wire::DuplicateMovement {
                    target_id: Some(i64::MAX - 2),
                    value: Some(common::proto::kompress::common::CellValue {
                        kind: Some(common::proto::kompress::common::cell_value::Kind::Decimal("-12.50".into())),
                    }),
                    ..Default::default()
                }],
                underlying_copies: Vec::new(),
                changes: vec![wire::DuplicateValueChange {
                    column: "price".to_owned(),
                    before: None,
                    after: Some(common::proto::kompress::common::CellValue {
                        kind: Some(common::proto::kompress::common::cell_value::Kind::Decimal("12.50".into())),
                    }),
                    retained_manual: None,
                    field_type: "decimal".to_owned(),
                }],
            }],
        });
        assert_eq!(response["inserted_id"], i64::MAX.to_string());
        assert_eq!(response["rows"][0]["id"], (i64::MAX - 1).to_string());
        assert_eq!(response["omitted"][0]["count"], 2);
        assert_eq!(response["rows"][0]["movements"][0]["target_id"], (i64::MAX - 2).to_string());
        assert_eq!(response["rows"][0]["movements"][0]["value"]["Decimal"], "-12.50");
        assert_eq!(response["rows"][0]["changes"][0]["before"], Value::Null);
    }
}
