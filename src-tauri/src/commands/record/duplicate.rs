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
pub struct Approval {
    preview_token: String,
    refresh_copied: bool,
    operation: SaveOperation,
}

fn duplicate_response(response: wire::RecordDuplicateResponse) -> Value {
    let rows = response.rows.into_iter().map(|row| json!({
        "table_name": row.table_name,
        "id": row.id.to_string(),
        "changes": row.changes.into_iter().map(|change| json!({
            "column": change.column,
            "field_type": change.field_type,
            "before": change.before,
            "after": change.after,
        })).collect::<Vec<_>>(),
    })).collect::<Vec<_>>();
    json!({
        "preview_token": response.preview_token,
        "rows": rows,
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
        refresh_copied: approval.as_ref().is_some_and(|choice| choice.refresh_copied),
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
            preview_token: "tree".to_owned(),
            rows: vec![wire::DuplicateSourceRow {
                table_name: "items".to_owned(),
                id: i64::MAX - 1,
                changes: vec![wire::DuplicateValueChange {
                    column: "price".to_owned(),
                    before: None,
                    after: Some("12.50".to_owned()),
                    field_type: "decimal".to_owned(),
                }],
            }],
        });
        assert_eq!(response["inserted_id"], i64::MAX.to_string());
        assert_eq!(response["rows"][0]["id"], (i64::MAX - 1).to_string());
        assert_eq!(response["rows"][0]["changes"][0]["before"], Value::Null);
    }
}
