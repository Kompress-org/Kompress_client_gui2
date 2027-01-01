use super::{AppState, SaveOperation, State, actions::connection, parse_record_id, prepare_record, refused_save_error, review::{RowChange, each}};
use crate::{commands::command_error, wire::Wire};
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DuplicateSource {
    id: String,
    revision: String,
    #[serde(default, skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    inherited_instants: std::collections::BTreeMap<String, String>,
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DuplicateRequestSource {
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

/// Rows of a table that are not copied with the record.
#[derive(serde::Serialize)]
pub struct OmittedRows {
    table_name: String,
    count: u32,
}

/// What a copy of the record holds. `inserted_id` is zero as long as it is only a preview.
#[derive(serde::Serialize)]
pub struct RecordDuplicate {
    preview_token: String,
    can_refresh_copied: bool,
    rows: Vec<RowChange>,
    omitted: Vec<OmittedRows>,
    inserted_id: Wire<i64>,
}

impl TryFrom<wire::RecordDuplicateResponse> for RecordDuplicate {
    type Error = String;

    fn try_from(response: wire::RecordDuplicateResponse) -> Result<Self, String> {
        Ok(Self {
            preview_token: response.preview_token,
            can_refresh_copied: response.can_refresh_copied,
            rows: each(response.rows)?,
            omitted: response.omitted.into_iter()
                .map(|group| OmittedRows { table_name: group.table_name, count: group.count }).collect(),
            inserted_id: Wire(response.new_id),
        })
    }
}

#[tauri::command]
pub async fn record_duplicate(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    source: DuplicateRequestSource,
    data: Value,
    options: DuplicateOptions,
    approval: Option<Approval>,
) -> Result<RecordDuplicate, String> {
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
    response.into_inner().try_into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn kept_drafts_retain_original_instants_without_a_second_override_model() {
        let draft = json!({
            "id": "42", "revision": "9007199254740993",
            "inheritedInstants": {"arrived": "2026-10-25T02:30:00"},
        });
        let source: DuplicateSource = serde_json::from_value(draft.clone()).unwrap();
        assert_eq!(serde_json::to_value(source).unwrap(), draft);
    }

    #[test]
    fn preview_and_insert_ids_survive_javascript_round_trip() {
        let response = serde_json::to_value(RecordDuplicate::try_from(wire::RecordDuplicateResponse {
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
                    mode_before: wire::RecordValueMode::Manual.into(),
                    mode_after: wire::RecordValueMode::Calculated.into(),
                    field_type: wire::RecordFieldKind::Decimal.into(),
                }],
            }],
        }).unwrap()).unwrap();
        assert_eq!(response["rows"][0]["changes"][0]["field_type"], "decimal");
        assert_eq!(response["rows"][0]["changes"][0]["mode_before"], "manual");
        assert_eq!(response["rows"][0]["changes"][0]["mode_after"], "calculated");
        assert_eq!(response["inserted_id"], i64::MAX.to_string());
        assert_eq!(response["rows"][0]["id"], (i64::MAX - 1).to_string());
        assert_eq!(response["omitted"][0]["count"], 2);
        assert_eq!(response["rows"][0]["movements"][0]["target_id"], (i64::MAX - 2).to_string());
        assert_eq!(response["rows"][0]["movements"][0]["value"]["Decimal"], "-12.50");
        assert_eq!(response["rows"][0]["changes"][0]["before"], Value::Null);
    }
}
