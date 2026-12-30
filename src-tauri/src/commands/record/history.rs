use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

fn history_field(field: &wire::RowHistoryField) -> Result<Value, String> {
    Ok(json!({
        "key": field.key.to_string(), "name": field.name, "currentName": field.current_name,
        "value": super::cell_json(field.value.as_ref()), "fieldType": super::field_kind(field.field_type)?,
        "unavailable": field.unavailable,
    }))
}

fn history_payload(row: wire::RowHistoryResponse) -> Result<Value, String> {
    // All ids and versions cross the webview boundary as decimal strings.
    let versions = row.versions.iter().map(|item| {
        let saved = wire::record_instant(item.saved_at.ok_or("Missing history timestamp")?)?;
        Ok(json!({ "version": item.version.to_string(), "savedAt": saved.to_string() }))
    }).collect::<Result<Vec<_>, String>>()?;
    let fields = row.fields.iter().map(history_field).collect::<Result<Vec<_>, _>>()?;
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
    let response = TablesDataClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024).get_row_history(request)
        .await.map_err(command_error)?.into_inner();
    history_payload(response)
}

fn version_info(item: wire::RecordVersionInfo) -> Result<Value, String> {
    let created = wire::record_instant(item.created_at.ok_or("Missing version timestamp")?)?;
    Ok(json!({
        "number": item.number.to_string(), "name": item.name, "actor": item.actor,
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
    revision: String, name: String, operation_id: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::CreateRecordVersionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?, name, operation_id,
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
    let fields = member.fields.iter().map(history_field).collect::<Result<Vec<_>, _>>()?;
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
        "id": member.row_id.to_string(), "version": member.generation.to_string(),
        "revision": member.row_revision.to_string(), "label": member.label, "baseline": member.baseline,
        "capturedAt": captured.map(|at| at.to_string()), "metadata": metadata,
        "fields": fields, "movements": movements, "postings": postings, "overrides": overrides,
        "relations": member.relations.iter().map(|link| json!({
            "column": link.column, "index": link.member_index, "incoming": link.incoming,
            "baseline": link.baseline,
        })).collect::<Vec<_>>(),
        "calculations": member.calculations.iter().map(|calc| json!({
            "column": calc.column, "formula": calc.formula, "inputs": calc.contributor_indices,
        })).collect::<Vec<_>>(),
    }))
}

#[tauri::command]
pub async fn read_named_version(
    state: State<'_, AppState>, profile: String, table: String, id: String, version: String,
) -> Result<Vec<Value>, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataVersionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        version: parse_record_id(&version)?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let graph = TablesDataClient::new(client.channel.clone())
        .max_decoding_message_size(16 * 1024 * 1024).get_record_version(request)
        .await.map_err(command_error)?.into_inner();
    let count = graph.members.len();
    if count == 0 { return Err("Missing version root".into()); }
    graph.members.into_iter().map(|member| version_member(member, count)).collect()
}

fn hook_payload(hook: wire::VersionHook) -> Value {
    json!({ "revision": hook.revision.to_string(), "script": hook.script })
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
    state: State<'_, AppState>, profile: String, table: String, revision: String, script: String,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::VersionHook {
        profile_name: profile, table_name: table, revision: parse_record_id(&revision)?, script,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let hook = TablesDataClient::new(client.channel.clone()).set_version_hook(request)
        .await.map_err(command_error)?.into_inner();
    Ok(hook_payload(hook))
}

fn copy_details(copy: &wire::RestoreCopy) -> Value {
    json!({
        "id": copy.id.to_string(),
        "version": copy.version.to_string(),
        "entry": copy.entry_id.map(|entry| entry.to_string()),
        "overridden": copy.overridden,
        "fromRecreatedOwner": copy.from_recreated_owner,
        "underlying": super::cell_json(copy.underlying_value.as_ref()),
    })
}

fn restore_changes(changes: &[wire::RowRestoreChange]) -> Result<Vec<Value>, String> {
    changes.iter().map(|item| Ok(json!({
        "column": item.column, "fieldType": super::field_kind(item.field_type)?,
        "before": super::cell_json(item.before.as_ref()), "after": super::cell_json(item.after.as_ref()),
        "sourceChanged": item.source_changed,
        "manualBefore": item.manual_before, "manualAfter": item.manual_after,
        "copyBefore": item.copy_before.as_ref().map(copy_details),
        "copyAfter": item.copy_after.as_ref().map(copy_details),
    }))).collect()
}

// Tauri serializes JSON numbers through JavaScript. Keep the protobuf integers
// exact on both trips through the webview, including the two revisions.
mod exact_id {
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(value: &i64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(value)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
        String::deserialize(deserializer)?.parse().map_err(serde::de::Error::custom)
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(remote = "wire::RowRestoreKeepCurrent", rename_all = "camelCase")]
struct KeepFields {
    #[serde(with = "exact_id")]
    table_id: i64,
    #[serde(with = "exact_id")]
    row_id: i64,
    #[serde(with = "exact_id")]
    version: i64,
    #[serde(with = "exact_id")]
    row_revision: i64,
    #[serde(with = "exact_id")]
    schema_revision: i64,
    #[serde(with = "exact_id")]
    column_id: i64,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(transparent)]
pub struct KeepCurrent(#[serde(with = "KeepFields")] wire::RowRestoreKeepCurrent);

fn restore_conflicts(conflicts: &[wire::RowRestoreConflict]) -> Result<Vec<Value>, String> {
    conflicts.iter().map(|conflict| {
        let kind = wire::RowRestoreConflictKind::try_from(conflict.kind).map_err(command_error)?;
        if kind == wire::RowRestoreConflictKind::Unspecified
            || (kind == wire::RowRestoreConflictKind::Removed) != conflict.current.is_none()
        {
            return Err("Invalid restore conflict".to_owned());
        }
        let keep = KeepCurrent(conflict.keep.ok_or("Missing restore decision")?);
        let saved = history_field(conflict.saved.as_ref().ok_or("Missing saved field")?)?;
        Ok(json!({
            "keep": keep, "kind": kind, "saved": saved, "resolved": conflict.resolved,
            "current": conflict.current.as_ref().map(history_field).transpose()?,
        }))
    }).collect()
}

#[derive(serde::Deserialize)]
pub struct ItemDecision {
    key: String,
    action: wire::RowRestoreAction,
}

async fn restore(
    state: &AppState, profile: String, table: String, id: String, version: String,
    include_owned: bool, keep_current: Vec<KeepCurrent>, item_decisions: Vec<ItemDecision>, confirmation: Option<String>,
) -> Result<Value, String> {
    let client = connection(state)?;
    let preview = confirmation.is_none();
    let args = wire::RowRestoreRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        version: parse_record_id(&version)?, include_owned, preview_token: confirmation.unwrap_or_default(),
        keep_current: keep_current.into_iter().map(|keep| keep.0).collect(),
        item_decisions: item_decisions.into_iter().map(|item| wire::RowRestoreDecision {
            key: item.key, action: item.action.into(),
        }).collect(),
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
        "conflicts": restore_conflicts(&response.conflicts)?,
        "items": response.items.iter().map(|item| {
            let issue = wire::RowRestoreIssue::try_from(item.issue).map_err(command_error)?;
            let selected = wire::RowRestoreAction::try_from(item.selected).map_err(command_error)?;
            let choices = item.choices.iter().copied().map(wire::RowRestoreAction::try_from)
                .collect::<Result<Vec<_>, _>>().map_err(command_error)?;
            Ok(json!({
                "table": item.table_name, "id": item.id.to_string(), "version": item.version.to_string(),
                "issue": (issue != wire::RowRestoreIssue::Unspecified).then_some(issue),
                "decisionKey": item.decision_key, "choices": choices,
                "selected": (selected != wire::RowRestoreAction::Unspecified).then_some(selected),
                "originalOwner": item.original_owner.map(|id| id.to_string()),
                "currentOwner": item.current_owner.map(|id| id.to_string()),
                "recreateParentIndex": item.recreate_parent_index,
                "conflicts": restore_conflicts(&item.conflicts)?,
                "changes": restore_changes(&item.changes)?,
            }))
        }).collect::<Result<Vec<_>, String>>()?,
    }))
}

#[tauri::command]
pub async fn preview_row_restore(
    state: State<'_, AppState>, profile: String, table: String, id: String, version: String,
    include_owned: bool, keep_current: Vec<KeepCurrent>, item_decisions: Vec<ItemDecision>,
) -> Result<Value, String> {
    restore(&state, profile, table, id, version, include_owned, keep_current, item_decisions, None).await
}

#[tauri::command]
pub async fn restore_row_version(
    state: State<'_, AppState>, profile: String, table: String, id: String, version: String,
    include_owned: bool, keep_current: Vec<KeepCurrent>, item_decisions: Vec<ItemDecision>, preview_token: String,
) -> Result<Value, String> {
    restore(&state, profile, table, id, version, include_owned, keep_current, item_decisions, Some(preview_token)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restore_decisions_round_trip_without_rounding_or_reusing_removed_columns() {
        let keep = wire::RowRestoreKeepCurrent {
            table_id: 1, row_id: i64::MAX, version: 3, column_id: i64::MAX - 1,
            row_revision: i64::MAX - 2, schema_revision: i64::MAX - 3,
        };
        let conflicts = restore_conflicts(&[wire::RowRestoreConflict {
            keep: Some(keep), kind: wire::RowRestoreConflictKind::Removed.into(),
            saved: Some(wire::RowHistoryField {
                key: keep.column_id, field_type: wire::RecordFieldKind::Text.into(), ..Default::default()
            }),
            ..Default::default()
        }]).unwrap();
        assert_eq!(conflicts[0]["kind"], "removed");
        assert_eq!(conflicts[0]["current"], Value::Null);
        let decision = conflicts[0]["keep"].clone();
        assert_eq!(decision["rowRevision"], keep.row_revision.to_string());
        assert_eq!(serde_json::from_value::<KeepCurrent>(decision).unwrap().0, keep);
    }

    #[test]
    fn restore_keeps_manual_terms_and_exact_ledger_positions() {
        let changes = restore_changes(&[wire::RowRestoreChange {
            field_type: wire::RecordFieldKind::Money.into(),
            copy_after: Some(wire::RestoreCopy {
                from_recreated_owner: false,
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
    fn named_version_preserves_baselines_and_validates_references() {
        let mut member = wire::VersionMember {
            table_id: i64::MAX, row_id: i64::MAX - 1, row_revision: i64::MAX - 2,
            baseline: true, captured_at: Some(wire::record_timestamp(jiff::Timestamp::UNIX_EPOCH)),
            relations: vec![wire::VersionRelation { member_index: 1, baseline: true, ..Default::default() }],
            calculations: vec![wire::VersionCalculation {
                contributor_indices: vec![0, 1], ..Default::default()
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
        assert_eq!(row["relations"][0]["baseline"], true);
        assert_eq!(row["calculations"][0]["inputs"], json!([0, 1]));
        assert_eq!(row["metadata"][i64::MAX.to_string()]["currency"], "EUR");
        assert!(version_member(member.clone(), 1).is_err());
        member.relations.clear();
        assert!(version_member(member, 1).is_err());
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
