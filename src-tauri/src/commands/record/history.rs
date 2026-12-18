use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

fn history_payload(row: wire::RowHistoryResponse) -> Result<Value, String> {
    // All ids and versions cross the webview boundary as decimal strings.
    let versions = row.versions.iter().map(|item| {
        let saved = wire::record_instant(item.saved_at.ok_or("Missing history timestamp")?)?;
        Ok(json!({ "version": item.version.to_string(), "savedAt": saved.to_string() }))
    }).collect::<Result<Vec<_>, String>>()?;
    let fields = row.fields.iter().map(|field| Ok(json!({
        "key": field.key.to_string(), "name": field.name, "currentName": field.current_name,
        "value": super::cell_json(field.value.as_ref()), "fieldType": super::field_kind(field.field_type)?,
        "unavailable": field.unavailable,
    }))).collect::<Result<Vec<_>, String>>()?;
    Ok(json!({
        "currentVersion": row.current_version.to_string(),
        "schemaCaptured": row.schema_captured,
        "versions": versions,
        "fields": fields,
        "links": row.links.iter().map(|link| json!({
            "column": link.column, "table": link.table_name,
            "id": link.id.to_string(), "version": link.version.to_string(),
        })).collect::<Vec<_>>(),
    }))
}

#[tauri::command]
pub async fn get_row_history(
    state: State<'_, AppState>, profile: String, table: String, id: String, version: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataVersionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        version: parse_record_id(&version)?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let response = TablesDataClient::new(client.channel.clone()).get_row_history(request)
        .await.map_err(command_error)?.into_inner();
    history_payload(response)
}

fn copy_details(copy: &wire::RestoreCopy) -> Value {
    json!({
        "id": copy.id.to_string(),
        "version": copy.version.to_string(),
        "entry": copy.entry_id.map(|entry| entry.to_string()),
        "overridden": copy.overridden,
        "underlying": super::cell_json(copy.underlying_value.as_ref()),
    })
}

fn restore_changes(changes: &[wire::RowRestoreChange]) -> Result<Vec<Value>, String> {
    changes.iter().map(|item| Ok(json!({
        "column": item.column, "fieldType": super::field_kind(item.field_type)?,
        "before": super::cell_json(item.before.as_ref()), "after": super::cell_json(item.after.as_ref()),
        "sourceChanged": item.source_changed,
        "copyBefore": item.copy_before.as_ref().map(copy_details),
        "copyAfter": item.copy_after.as_ref().map(copy_details),
    }))).collect()
}

async fn restore(
    state: &AppState, profile: String, table: String, id: String, version: String,
    include_owned: bool, confirmation: Option<String>,
) -> Result<Value, String> {
    let client = connection(state)?;
    let preview = confirmation.is_none();
    let args = wire::RowRestoreRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        version: parse_record_id(&version)?, include_owned, preview_token: confirmation.unwrap_or_default(),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let mut service = TablesDataClient::new(client.channel.clone());
    let response = if preview {
        service.preview_row_restore(request).await
    } else {
        service.restore_row_version(request).await
    }.map_err(command_error)?.into_inner();
    Ok(json!({
        "currentVersion": response.current_version.to_string(),
        "revision": response.row_revision.to_string(),
        "previewToken": response.preview_token,
        "changes": restore_changes(&response.changes)?,
        "items": response.items.iter().map(|item| {
            let issue = wire::RowRestoreIssue::try_from(item.issue).map_err(command_error)?;
            Ok(json!({
                "table": item.table_name, "id": item.id.to_string(), "version": item.version.to_string(),
                "issue": (issue != wire::RowRestoreIssue::Unspecified).then_some(issue),
                "incompatibleColumns": item.incompatible_columns,
                "changes": restore_changes(&item.changes)?,
            }))
        }).collect::<Result<Vec<_>, String>>()?,
    }))
}

#[tauri::command]
pub async fn preview_row_restore(
    state: State<'_, AppState>, profile: String, table: String, id: String, version: String,
    include_owned: bool,
) -> Result<Value, String> {
    restore(&state, profile, table, id, version, include_owned, None).await
}

#[tauri::command]
pub async fn restore_row_version(
    state: State<'_, AppState>, profile: String, table: String, id: String, version: String,
    include_owned: bool, preview_token: String,
) -> Result<Value, String> {
    restore(&state, profile, table, id, version, include_owned, Some(preview_token)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restore_keeps_manual_terms_and_exact_ledger_positions() {
        let changes = restore_changes(&[wire::RowRestoreChange {
            field_type: wire::RecordFieldKind::Money.into(),
            copy_after: Some(wire::RestoreCopy {
                id: i64::MAX, version: 2, entry_id: Some(i64::MAX - 1),
                overridden: true, underlying_value: Some(common::proto::kompress::common::CellValue {
                    kind: Some(common::proto::kompress::common::cell_value::Kind::Money(
                        common::proto::kompress::common::Money { amount: "150.00".into(), currency: "EUR".into() },
                    )),
                }),
            }),
            ..Default::default()
        }]).unwrap();
        let copy = &changes[0]["copyAfter"];
        assert_eq!(copy["id"], i64::MAX.to_string());
        assert_eq!(copy["entry"], (i64::MAX - 1).to_string());
        assert_eq!(copy["underlying"]["Money"], json!({ "amount": "150.00", "currency": "EUR" }));
    }

    #[test]
    fn history_handles_exact_64_bit_references() {
        let payload = history_payload(wire::RowHistoryResponse {
            current_version: i64::MAX,
            versions: vec![wire::RowHistoryVersion {
                version: i64::MAX - 1, saved_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
            }],
            fields: vec![wire::RowHistoryField {
                key: i64::MAX, field_type: wire::RecordFieldKind::RawDatetime.into(), ..Default::default()
            }],
            links: vec![wire::RowHistoryLink {
                id: i64::MAX, version: i64::MAX - 2, ..Default::default()
            }],
            ..Default::default()
        }).unwrap();
        assert_eq!(payload["fields"][0]["key"], i64::MAX.to_string());
        assert_eq!(payload["fields"][0]["fieldType"], "raw_datetime");
        assert_eq!(payload["versions"][0]["savedAt"], "1970-01-01T00:00:00Z");
        assert_eq!(payload["currentVersion"], i64::MAX.to_string());
        assert_eq!(payload["versions"][0]["version"], (i64::MAX - 1).to_string());
        assert_eq!(payload["links"][0]["id"], i64::MAX.to_string());
        assert_eq!(payload["links"][0]["version"], (i64::MAX - 2).to_string());
    }
}
