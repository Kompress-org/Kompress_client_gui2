use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::domain::{DocumentId, DocumentRevision};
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
        "versionId": item.version_id.to_string(), "rootTable": item.root_table_name,
        "rootId": item.root_id.to_string(),
        "createdAt": created.to_string(),
    }))
}

#[tauri::command]
pub async fn list_record_versions(
    state: State<'_, AppState>, profile: String, table: String, id: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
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
    if member.relations.iter().any(|link| link.member_index as usize >= count)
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
        "id": member.row_id.to_string(),
        "revision": member.record_revision.to_string(), "label": member.label, "baseline": member.baseline,
        "capturedAt": captured.map(|at| at.to_string()), "metadata": metadata,
        "fields": fields, "movements": movements, "postings": postings, "overrides": overrides,
        "relations": relations,
        "calculations": member.calculations.iter().map(|calc| json!({
            "key": calc.key.map(|key| key.to_string()),
            "column": calc.column, "formula": calc.formula, "inputs": calc.contributor_indices,
        })).collect::<Vec<_>>(),
    }))
}

#[tauri::command]
pub async fn read_named_version(
    state: State<'_, AppState>, profile: String, table: String, id: String, version_id: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetRecordVersionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        version_id: parse_record_id(&version_id)?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let graph = TablesDataClient::new(client.channel.clone())
        .max_decoding_message_size(32 * 1024 * 1024).get_record_version(request)
        .await.map_err(command_error)?.into_inner();
    let index = graph.member_index;
    if index as usize >= graph.members.len() { return Err("Missing version member".into()); }
    let mut result = json!({ "index": index });
    result["members"] = Value::Array(version_graph(graph)?);
    Ok(result)
}

#[tauri::command]
pub async fn read_document_sources(
    state: State<'_, AppState>, profile: String, document_id: DocumentId, document_revision: DocumentRevision,
) -> Result<Vec<Value>, String> {
    use common::proto::kompress::document_data::document_data_service_client::DocumentDataServiceClient;
    let client = connection(&state)?;
    let args = crate::commands::documents::revision_ref(profile, document_id, document_revision);
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let graph = DocumentDataServiceClient::new(client.channel.clone())
        .max_decoding_message_size(32 * 1024 * 1024).get_document_sources(request)
        .await.map_err(command_error)?.into_inner();
    version_graph(graph)
}

fn version_graph(graph: wire::RecordVersionGraph) -> Result<Vec<Value>, String> {
    let count = graph.members.len();
    if count == 0 { return Err("Missing version root".into()); }
    graph.members.into_iter().map(|member| version_member(member, count)).collect()
}

fn version_policy_json(policy: wire::RecordVersionPolicy) -> Value {
    json!({ "revision": policy.revision.to_string(), "script": policy.script, "buttons": policy.buttons, "manual": policy.manual })
}

#[tauri::command]
pub async fn get_record_version_policy(
    state: State<'_, AppState>, profile: String, table: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::GetRecordVersionPolicyRequest { profile_name: profile, table_name: table };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let policy = TablesDataClient::new(client.channel.clone()).get_record_version_policy(request)
        .await.map_err(command_error)?.into_inner();
    Ok(version_policy_json(policy))
}

#[tauri::command]
pub async fn set_record_version_policy(
    state: State<'_, AppState>, profile: String, table: String, expected_revision: String,
    manual: bool, buttons: Vec<String>, script: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::SetRecordVersionPolicyRequest {
        profile_name: profile, table_name: table, expected_revision: policy_revision(&expected_revision)?,
        manual, buttons, script,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let policy = TablesDataClient::new(client.channel.clone()).set_record_version_policy(request)
        .await.map_err(command_error)?.into_inner();
    Ok(version_policy_json(policy))
}

/// Zero is the revision of a table that has no policy yet.
fn policy_revision(value: &str) -> Result<i64, String> {
    value.parse().ok().filter(|revision| *revision >= 0)
        .ok_or_else(|| format!("Invalid version policy revision: {value}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_policy_separates_manual_buttons_from_steel_events() {
        let wire = wire::RecordVersionPolicy {
            revision: i64::MAX,
            manual: true,
            buttons: vec!["Approved".to_owned()],
            script: r#"(when (changed-to? "Stav" "k") (create-version "Order confirmed"))"#.to_owned(),
            ..Default::default()
        };
        let policy = version_policy_json(wire.clone());
        assert_eq!(policy["revision"], i64::MAX.to_string());
        assert_eq!(policy["manual"], true);
        assert_eq!(policy["buttons"], json!(["Approved"]));
        assert_eq!(policy["script"], wire.script);
        assert_eq!(policy_revision(policy["revision"].as_str().unwrap()).unwrap(), i64::MAX);
    }

    #[test]
    fn a_table_without_a_version_policy_has_revision_zero() {
        let none = version_policy_json(wire::RecordVersionPolicy::default());
        assert_eq!(policy_revision(none["revision"].as_str().unwrap()).unwrap(), 0);
        for invalid in ["", "-1", "9223372036854775808"] {
            assert!(policy_revision(invalid).is_err());
        }
    }

    #[test]
    fn participant_history_keeps_version_and_root_ids_distinct_from_local_numbers() {
        let item = wire::RecordVersionInfo {
            number: 1, version_id: i64::MAX, root_table_name: "Orders".into(), root_id: i64::MAX - 1,
            created_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
            ..Default::default()
        };
        let row = version_info(item).unwrap();
        assert_eq!(row["number"], "1");
        assert_eq!(row["versionId"], i64::MAX.to_string());
        assert_eq!(row["rootTable"], "Orders");
        assert_eq!(row["rootId"], (i64::MAX - 1).to_string());
    }

    #[test]
    fn named_version_preserves_baselines_and_validates_references() {
        let mut member = wire::VersionMember {
            table_id: i64::MAX, row_id: i64::MAX - 1, record_revision: i64::MAX - 2,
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
