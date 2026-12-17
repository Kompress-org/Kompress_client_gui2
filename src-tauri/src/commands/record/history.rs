use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

fn history_payload(row: wire::RowHistoryResponse) -> Value {
    // All ids and versions cross the webview boundary as decimal strings.
    json!({
        "currentVersion": row.current_version.to_string(),
        "schemaCaptured": row.schema_captured,
        "versions": row.versions.iter().map(|item| json!({
            "version": item.version.to_string(), "savedAt": item.saved_at,
        })).collect::<Vec<_>>(),
        "fields": row.fields.iter().map(|field| json!({
            "key": field.key, "name": field.name, "currentName": field.current_name,
            "value": field.value, "fieldType": field.field_type, "currency": field.currency,
            "unavailable": field.unavailable,
        })).collect::<Vec<_>>(),
        "links": row.links.iter().map(|link| json!({
            "column": link.column, "table": link.table_name,
            "id": link.id.to_string(), "version": link.version.to_string(),
        })).collect::<Vec<_>>(),
    })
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
    Ok(history_payload(response))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn history_handles_exact_64_bit_references() {
        let payload = history_payload(wire::RowHistoryResponse {
            current_version: i64::MAX,
            versions: vec![wire::RowHistoryVersion { version: i64::MAX - 1, ..Default::default() }],
            links: vec![wire::RowHistoryLink {
                id: i64::MAX, version: i64::MAX - 2, ..Default::default()
            }],
            ..Default::default()
        });
        assert_eq!(payload["currentVersion"], i64::MAX.to_string());
        assert_eq!(payload["versions"][0]["version"], (i64::MAX - 1).to_string());
        assert_eq!(payload["links"][0]["id"], i64::MAX.to_string());
        assert_eq!(payload["links"][0]["version"], (i64::MAX - 2).to_string());
    }
}
