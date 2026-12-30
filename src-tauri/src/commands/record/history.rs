use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

fn version_field(field: &wire::VersionField) -> Result<Value, String> {
    Ok(json!({
        "key": field.key.to_string(), "name": field.name, "label": field.label,
        "value": super::cell_json(field.value.as_ref()), "fieldType": super::field_kind(field.field_type)?,
    }))
}

fn version_info(item: wire::RecordVersionInfo) -> Result<Value, String> {
    let created = wire::record_instant(item.created_at.ok_or("Missing version timestamp")?)?;
    Ok(json!({
        "number": item.number.to_string(), "name": item.name, "actor": item.actor,
        "snapshotId": item.snapshot_id.to_string(), "rootTable": item.root_table_name,
        "rootId": item.root_id.to_string(),
        "createdAt": created.to_string(),
    }))
}

#[tauri::command]
pub async fn list_record_versions(
    state: State<'_, AppState>, profile: String, table: String, id: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataRequest {
        profile_name: profile, table_name: table, id: history_id(id.as_deref())?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let list = TablesDataClient::new(client.channel.clone()).list_record_versions(request)
        .await.map_err(command_error)?.into_inner();
    let versions = list.versions.into_iter().map(version_info).collect::<Result<Vec<_>, _>>()?;
    Ok(json!({ "versions": versions, "buttons": list.buttons, "manual": list.manual }))
}

#[tauri::command]
pub async fn create_record_version(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    revision: String, version_review_token: String, name: String, operation_id: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::CreateRecordVersionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?, version_review_token, name, operation_id,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let saved = TablesDataClient::new(client.channel.clone()).create_record_version(request)
        .await.map_err(command_error)?.into_inner();
    version_info(saved)
}

fn version_member(member: wire::VersionMember, count: usize) -> Result<Value, String> {
    if (member.deferred && member.relation_path.is_empty())
        || member.relations.iter().any(|link| link.member_index as usize >= count)
        || member.calculations.iter().flat_map(|calc| &calc.contributor_indices)
            .any(|index| *index as usize >= count)
    {
        return Err("Invalid version reference".into());
    }
    let metadata = member.field_metadata.into_iter().map(|field| {
        let rounding = wire::VersionRounding::try_from(field.rounding).map_err(command_error)?;
        Ok((field.key.to_string(), json!({ "currency": field.currency, "rounding": rounding as i32 })))
    }).collect::<Result<serde_json::Map<_, _>, String>>()?;
    let fields = member.fields.iter().map(version_field).collect::<Result<Vec<_>, _>>()?;
    let relations = member.relations.into_iter().map(|link| {
        let captured = link.captured_at.map(wire::record_instant).transpose()?;
        Ok(json!({
            "key": link.key.map(|key| key.to_string()),
            "tableVersionId": link.table_version_id.to_string(), "rowId": link.row_id.to_string(),
            "column": link.column, "index": link.member_index, "incoming": link.incoming,
            "baseline": link.baseline, "capturedAt": captured.map(|at| at.to_string()),
        }))
    }).collect::<Result<Vec<_>, String>>()?;
    let captured = member.captured_at.map(wire::record_instant).transpose()?;
    let movements = super::actions::ledger_movements(member.movements)?;
    let postings = super::duplicate::movements_json(member.postings)?;
    let overrides = member.overrides.into_iter().map(|item| {
        let source = wire::OverrideSource::try_from(item.source).map_err(command_error)?;
        if source == wire::OverrideSource::Unspecified {
            return Err("Missing manual value source".to_owned());
        }
        Ok(json!({
            "column": item.column, "source": source as i32,
            "expected": item.expected_value, "actual": item.actual_value,
            "at": item.overridden_at, "by": item.overridden_by,
        }))
    }).collect::<Result<Vec<_>, String>>()?;
    Ok(json!({
        "tableId": member.table_id.to_string(), "table": member.table_name,
        "id": member.row_id.to_string(), "tableVersionId": member.table_version_id.to_string(),
        "deferred": member.deferred, "relationPath": member.relation_path,
        "revision": member.row_revision.to_string(), "label": member.label, "baseline": member.baseline,
        "capturedAt": captured.map(|at| at.to_string()), "metadata": metadata,
        "fields": fields, "movements": movements, "postings": postings, "overrides": overrides,
        "relations": relations,
        "calculations": member.calculations.iter().map(|calc| json!({
            "key": calc.key.map(|key| key.to_string()),
            "column": calc.column, "formula": calc.formula, "inputs": calc.contributor_indices,
        })).collect::<Vec<_>>(),
    }))
}

fn history_id(id: Option<&str>) -> Result<i64, String> {
    match id {
        None => Ok(0),
        Some(id) => match parse_record_id(id)? {
            value @ 1.. => Ok(value),
            _ => Err("Invalid record ID".into()),
        },
    }
}

fn version_request(profile: String, table: String, id: Option<&str>, snapshot_id: &str) -> Result<wire::GetRecordVersionRequest, String> {
    Ok(wire::GetRecordVersionRequest {
        profile_name: profile, table_name: table, id: history_id(id)?,
        snapshot_id: parse_record_id(snapshot_id)?,
    })
}

#[tauri::command]
pub async fn read_version_rows(
    state: State<'_, AppState>, profile: String, table: String, id: Option<String>, snapshot_id: String,
    table_version_id: String, start_row_id: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetVersionRowsRequest {
        version: Some(version_request(profile, table, id.as_deref(), &snapshot_id)?),
        table_version_id: parse_record_id(&table_version_id)?,
        start_row_id: start_row_id.as_deref().map(parse_record_id).transpose()?,
        limit: 25,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let page = TablesDataClient::new(client.channel.clone())
        .max_decoding_message_size(32 * 1024 * 1024).get_version_rows(request)
        .await.map_err(command_error)?.into_inner();
    version_page(page)
}

fn version_page(page: wire::VersionRows) -> Result<Value, String> {
    let rows = page.rows.into_iter().map(|row| {
        let fields = row.fields.iter().map(version_field).collect::<Result<Vec<_>, _>>()?;
        Ok(json!({ "id": row.row_id.to_string(), "label": row.label, "fields": fields, "deferred": row.deferred }))
    }).collect::<Result<Vec<_>, String>>()?;
    Ok(json!({ "rows": rows, "nextRowId": page.next_row_id.map(|id| id.to_string()) }))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionRow {
    table_version_id: String,
    row_id: String,
    relation_path: Vec<u32>,
}

#[tauri::command]
pub async fn read_named_version(
    state: State<'_, AppState>, profile: String, table: String, id: Option<String>, snapshot_id: String,
    row: Option<VersionRow>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let version = version_request(profile, table, id.as_deref(), &snapshot_id)?;
    let mut api = TablesDataClient::new(client.channel.clone()).max_decoding_message_size(32 * 1024 * 1024);
    let auth = client.auth_token.as_deref();
    let graph = if let Some(row) = row {
        let args = wire::GetVersionRowRequest {
            version: Some(version), table_version_id: parse_record_id(&row.table_version_id)?,
            row_id: parse_record_id(&row.row_id)?, relation_path: row.relation_path,
        };
        api.get_version_row(authenticated_request(auth, args).map_err(command_error)?).await
    } else {
        api.get_record_version(authenticated_request(auth, version).map_err(command_error)?).await
    }.map_err(command_error)?.into_inner();
    named_version(graph)
}

fn named_version(graph: wire::RecordVersionGraph) -> Result<Value, String> {
    let index = graph.member_index;
    let tables_only = graph.overview_too_large && graph.members.is_empty() && !graph.tables.is_empty();
    if !tables_only && index as usize >= graph.members.len() { return Err("Missing version member".into()); }
    let tables = graph.tables.iter().map(|table| json!({
        "tableId": table.table_id.to_string(), "table": table.table_name,
        "tableVersionId": table.table_version_id.to_string(),
        "number": table.number.to_string(), "rowCount": table.row_count.to_string(),
    })).collect::<Vec<_>>();
    Ok(json!({
        "index": index, "tables": tables, "moreIncoming": graph.more_incoming,
        "overviewTooLarge": graph.overview_too_large,
        "members": if tables_only { Vec::new() } else { version_graph(graph)? },
    }))
}

#[tauri::command]
pub async fn read_document_sources(
    state: State<'_, AppState>, profile: String, document_id: String, revision: i32,
) -> Result<Vec<Value>, String> {
    use common::proto::kompress::document_data::{
        DocumentRevisionRequest, document_data_service_client::DocumentDataServiceClient,
    };
    let client = connection(&state)?;
    let args = DocumentRevisionRequest {
        profile_name: profile, document_id: parse_record_id(&document_id)?, expected_version_number: revision,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let graph = DocumentDataServiceClient::new(client.channel.clone())
        .max_decoding_message_size(32 * 1024 * 1024).get_document_sources(request)
        .await.map_err(command_error)?.into_inner();
    version_graph(graph)
}

fn version_graph(graph: wire::RecordVersionGraph) -> Result<Vec<Value>, String> {
    let count = graph.members.len();
    if count == 0 { return Err("Missing version root".into()); }
    for link in graph.members.iter().flat_map(|row| &row.relations) {
        if link.table_version_id != 0 {
            let target = graph.members.get(link.member_index as usize).ok_or("Invalid version reference")?;
            if (target.table_version_id, target.row_id) != (link.table_version_id, link.row_id) {
                return Err("Invalid version reference".into());
            }
        }
    }
    graph.members.into_iter().map(|member| version_member(member, count)).collect()
}

fn hook_payload(hook: wire::VersionHook) -> Value {
    json!({ "revision": hook.revision.to_string(), "script": hook.script, "buttons": hook.buttons, "manual": hook.manual })
}

#[tauri::command]
pub async fn get_version_hook(
    state: State<'_, AppState>, profile: String, table: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataRequest { profile_name: profile, table_name: table, id: 0 };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let hook = TablesDataClient::new(client.channel.clone()).get_version_hook(request)
        .await.map_err(command_error)?.into_inner();
    Ok(hook_payload(hook))
}

#[tauri::command]
pub async fn set_version_hook(
    state: State<'_, AppState>, profile: String, table: String, revision: String,
    manual: bool, buttons: Vec<String>, script: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::VersionHook {
        profile_name: profile, table_name: table, revision: parse_record_id(&revision)?, manual, buttons, script,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let hook = TablesDataClient::new(client.channel.clone()).set_version_hook(request)
        .await.map_err(command_error)?.into_inner();
    Ok(hook_payload(hook))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_hook_separates_manual_buttons_from_steel_events() {
        let wire = wire::VersionHook {
            revision: i64::MAX,
            manual: true,
            buttons: vec!["Approved".to_owned()],
            script: r#"(when (changed-to? "Stav" "k") (create-version "Order confirmed"))"#.to_owned(),
            ..Default::default()
        };
        let hook = hook_payload(wire.clone());
        assert_eq!(hook["revision"], i64::MAX.to_string());
        assert_eq!(hook["manual"], true);
        assert_eq!(hook["buttons"], json!(["Approved"]));
        assert_eq!(hook["script"], wire.script);
    }

    #[test]
    fn participant_history_keeps_snapshot_and_root_ids_distinct_from_local_numbers() {
        let item = wire::RecordVersionInfo {
            number: 1, snapshot_id: i64::MAX, root_table_name: "Orders".into(), root_id: i64::MAX - 1,
            created_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
            ..Default::default()
        };
        let row = version_info(item).unwrap();
        assert_eq!(row["number"], "1");
        assert_eq!(row["snapshotId"], i64::MAX.to_string());
        assert_eq!(row["rootTable"], "Orders");
        assert_eq!(row["rootId"], (i64::MAX - 1).to_string());
    }

    #[test]
    fn table_history_needs_no_live_row_but_keeps_the_snapshot_id() {
        let request = version_request("Demo".into(), "Customers".into(), None, &i64::MAX.to_string()).unwrap();
        assert_eq!(request.id, 0);
        assert_eq!(request.snapshot_id, i64::MAX);
        assert_eq!(history_id(Some("3")).unwrap(), 3);
        assert!(history_id(Some("")).is_err());
        assert!(history_id(Some("0")).is_err());
    }

    #[test]
    fn version_pages_keep_exact_cursors_labels_and_typed_money() {
        use common::proto::kompress::common::{CellValue, Money, cell_value::Kind};
        let page = version_page(wire::VersionRows {
            next_row_id: Some(i64::MAX),
            rows: vec![wire::VersionMember {
                row_id: i64::MAX - 1, label: vec!["Anna".into()],
                fields: vec![wire::VersionField {
                    key: 7, name: "Total".into(), field_type: wire::RecordFieldKind::Money.into(),
                    value: Some(CellValue { kind: Some(Kind::Money(Money {
                        amount: "10.50".into(), currency: "EUR".into(),
                    })) }),
                    ..Default::default()
                }],
                ..Default::default()
            }],
        }).unwrap();
        assert_eq!(page["nextRowId"], i64::MAX.to_string());
        assert_eq!(page["rows"][0]["id"], (i64::MAX - 1).to_string());
        assert_eq!(page["rows"][0]["label"][0], "Anna");
        assert_eq!(page["rows"][0]["fields"][0]["value"]["Money"], json!({ "amount": "10.50", "currency": "EUR" }));
        let large = version_page(wire::VersionRows {
            rows: vec![wire::VersionMember { row_id: 3, deferred: true, ..Default::default() }],
            next_row_id: Some(4),
        }).unwrap();
        assert_eq!(large["rows"][0]["deferred"], true);
        assert_eq!(large["nextRowId"], "4");
        let empty = version_page(Default::default()).unwrap();
        assert_eq!(empty, json!({ "rows": [], "nextRowId": null }));
    }

    #[test]
    fn oversized_overview_keeps_empty_tables_browsable() {
        let mut graph = wire::RecordVersionGraph {
            tables: vec![wire::VersionTable {
                table_version_id: 14, table_id: 8, table_name: "Products".into(),
                number: 1, row_count: 0,
            }],
            ..Default::default()
        };
        assert!(named_version(graph.clone()).is_err());
        graph.overview_too_large = true;
        let view = named_version(graph).unwrap();
        assert_eq!(view["tables"][0]["rowCount"], "0");
        assert_eq!(view["overviewTooLarge"], true);
        assert_eq!(view["members"], json!([]));
    }

    #[test]
    fn deferred_held_links_require_a_saved_path() {
        let mut held = wire::VersionMember { deferred: true, baseline: true, ..Default::default() };
        assert!(version_member(held.clone(), 1).is_err());
        held.relation_path = vec![2, 0];
        let member = version_member(held, 1).unwrap();
        assert_eq!(member["deferred"], true);
        assert_eq!(member["relationPath"], json!([2, 0]));
        assert_eq!(member["baseline"], true);
    }

    #[test]
    fn version_links_require_the_exact_table_version_and_row() {
        let mut graph = wire::RecordVersionGraph {
            tables: vec![wire::VersionTable {
                table_version_id: i64::MAX, table_id: 7, table_name: "Customers".into(),
                number: 2, row_count: 3,
            }],
            members: vec![
                wire::VersionMember {
                    relations: vec![wire::VersionRelation {
                        member_index: 1, table_version_id: i64::MAX, row_id: 2, ..Default::default()
                    }],
                    ..Default::default()
                },
                wire::VersionMember {
                    table_version_id: i64::MAX, table_id: 7, row_id: 2, ..Default::default()
                },
            ],
            more_incoming: true,
            ..Default::default()
        };
        let view = named_version(graph.clone()).unwrap();
        assert_eq!(view["tables"][0]["tableVersionId"], i64::MAX.to_string());
        assert_eq!(view["tables"][0]["number"], "2");
        assert_eq!(view["tables"][0]["rowCount"], "3");
        assert_eq!(view["moreIncoming"], true);
        assert_eq!(view["members"][0]["relations"][0]["tableVersionId"], i64::MAX.to_string());
        assert_eq!(view["members"][0]["relations"][0]["rowId"], "2");
        graph.members[1].table_version_id -= 1;
        assert!(named_version(graph.clone()).is_err());
        graph.members[1].table_version_id = i64::MAX;
        graph.members[1].row_id = 3;
        assert!(named_version(graph).is_err());
    }

    #[test]
    fn named_version_preserves_baselines_and_validates_references() {
        let mut member = wire::VersionMember {
            table_id: i64::MAX, row_id: i64::MAX - 1, row_revision: i64::MAX - 2,
            baseline: true, captured_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
            relations: vec![wire::VersionRelation {
                key: Some(i64::MAX - 4), member_index: 1, baseline: true, captured_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
                ..Default::default()
            }],
            fields: vec![wire::VersionField {
                key: 12, name: "State".into(), field_type: wire::RecordFieldKind::Text.into(),
                label: Some("Approved".into()),
                value: Some(common::proto::kompress::common::CellValue {
                    kind: Some(common::proto::kompress::common::cell_value::Kind::Text("k".into())),
                }),
            }],
            movements: vec![wire::LedgerMovement {
                entry_id: Some(i64::MAX - 6),
                created_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
                ..Default::default()
            }],
            calculations: vec![wire::VersionCalculation {
                key: Some(i64::MAX - 5), contributor_indices: vec![0, 1], ..Default::default()
            }],
            postings: vec![wire::DuplicateMovement {
                target_id: Some(i64::MAX - 3),
                value: Some(common::proto::kompress::common::CellValue {
                    kind: Some(common::proto::kompress::common::cell_value::Kind::Boolean(false)),
                }),
                ..Default::default()
            }],
            field_metadata: vec![wire::VersionFieldMetadata {
                key: i64::MAX, currency: Some("EUR".into()), ..Default::default()
            }],
            ..Default::default()
        };
        let row = version_member(member.clone(), 2).unwrap();
        assert_eq!(row["tableId"], i64::MAX.to_string());
        assert_eq!(row["id"], (i64::MAX - 1).to_string());
        assert_eq!(row["revision"], (i64::MAX - 2).to_string());
        assert_eq!(row["baseline"], true);
        assert_eq!(row["postings"][0]["target_id"], (i64::MAX - 3).to_string());
        assert_eq!(row["postings"][0]["value"]["Boolean"], false);
        assert_eq!(row["capturedAt"], "1970-01-01T00:00:00Z");
        assert_eq!(row["relations"][0]["key"], (i64::MAX - 4).to_string());
        assert_eq!(row["calculations"][0]["key"], (i64::MAX - 5).to_string());
        assert_eq!(row["relations"][0]["baseline"], true);
        assert_eq!(row["relations"][0]["capturedAt"], "1970-01-01T00:00:00Z");
        assert_eq!(row["fields"][0]["value"]["Text"], "k");
        assert_eq!(row["fields"][0]["label"], "Approved");
        assert_eq!(row["movements"][0]["entryId"], (i64::MAX - 6).to_string());
        assert_eq!(row["calculations"][0]["inputs"], json!([0, 1]));
        assert_eq!(row["metadata"][i64::MAX.to_string()]["currency"], "EUR");
        assert!(version_member(member.clone(), 1).is_err());
        member.relations.clear();
        assert!(version_member(member, 1).is_err());
    }
}
