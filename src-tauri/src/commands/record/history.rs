use super::review::{LedgerPosting, cell, each, field_kind};
use super::{AppState, State, actions::{LedgerMovement, connection}, parse_record_id};
use crate::{commands::command_error, wire::{Number, Wire}};
use common::domain::{DocumentId, DocumentRevision};
use common::proto::kompress::common::cell_value::Kind;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use std::collections::BTreeMap;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionField {
    key: Wire<i64>,
    name: String,
    label: Option<String>,
    value: Option<Wire<Kind>>,
    field_type: wire::RecordFieldKind,
}

impl TryFrom<wire::VersionField> for VersionField {
    type Error = String;

    fn try_from(field: wire::VersionField) -> Result<Self, String> {
        Ok(Self {
            key: Wire(field.key),
            name: field.name,
            label: field.label,
            value: cell(field.value),
            field_type: field_kind(field.field_type)?,
        })
    }
}

/// A named version. `number` counts the versions of its root record, `version_id` is its identity.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    number: Wire<i64>,
    name: String,
    actor: String,
    version_id: Wire<i64>,
    root_table: String,
    root_id: Wire<i64>,
    created_at: String,
}

impl TryFrom<wire::RecordVersionInfo> for VersionInfo {
    type Error = String;

    fn try_from(item: wire::RecordVersionInfo) -> Result<Self, String> {
        let created = wire::record_instant(item.created_at.ok_or("Missing version timestamp")?)?;
        Ok(Self {
            number: Wire(item.number),
            name: item.name,
            actor: item.actor,
            version_id: Wire(item.version_id),
            root_table: item.root_table_name,
            root_id: Wire(item.root_id),
            created_at: created.to_string(),
        })
    }
}

/// The versions of a record and how a new one can be made.
#[derive(serde::Serialize)]
pub struct VersionList {
    versions: Vec<VersionInfo>,
    buttons: Vec<String>,
    manual: bool,
}

#[tauri::command]
pub async fn list_record_versions(
    state: State<'_, AppState>, profile: String, table: String, id: String,
) -> Result<VersionList, String> {
    let client = connection(&state)?;
    let args = wire::GetTableDataRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let list = TablesDataClient::new(client.channel.clone()).list_record_versions(request)
        .await.map_err(command_error)?.into_inner();
    Ok(VersionList { versions: each(list.versions)?, buttons: list.buttons, manual: list.manual })
}

#[tauri::command]
pub async fn create_record_version(
    state: State<'_, AppState>, profile: String, table: String, id: String,
    revision: String, version_review_token: String, name: String, operation_id: String,
) -> Result<VersionInfo, String> {
    let client = connection(&state)?;
    let args = wire::CreateRecordVersionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?, version_review_token, name, operation_id,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let saved = TablesDataClient::new(client.channel.clone()).create_record_version(request)
        .await.map_err(command_error)?.into_inner();
    saved.try_into()
}

#[derive(serde::Serialize)]
pub struct VersionFieldMetadata {
    currency: Option<String>,
    rounding: Number<wire::VersionRounding>,
}

/// A link of a member to another one, by its place in the version.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionRelation {
    key: Wire<Option<i64>>,
    column: String,
    index: u32,
    incoming: bool,
    baseline: bool,
    captured_at: Option<String>,
}

#[derive(serde::Serialize)]
pub struct VersionOverride {
    column: String,
    source: Number<wire::OverrideSource>,
    expected: String,
    actual: String,
    at: String,
    by: Option<String>,
}

/// A formula and the members it read, by their place in the version.
#[derive(serde::Serialize)]
pub struct VersionCalculation {
    key: Wire<Option<i64>>,
    column: String,
    formula: String,
    inputs: Vec<u32>,
}

/// One record as the version keeps it.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionMember {
    table_id: Wire<i64>,
    table: String,
    id: Wire<i64>,
    revision: Wire<i64>,
    label: Vec<String>,
    baseline: bool,
    captured_at: Option<String>,
    /// By the identity of the column.
    metadata: BTreeMap<String, VersionFieldMetadata>,
    fields: Vec<VersionField>,
    movements: Vec<LedgerMovement>,
    postings: Vec<LedgerPosting>,
    overrides: Vec<VersionOverride>,
    relations: Vec<VersionRelation>,
    calculations: Vec<VersionCalculation>,
}

fn version_member(member: wire::VersionMember, count: usize) -> Result<VersionMember, String> {
    if member.relations.iter().any(|link| link.member_index as usize >= count)
        || member.calculations.iter().flat_map(|calc| &calc.contributor_indices)
            .any(|index| *index as usize >= count)
    {
        return Err("Invalid version reference".into());
    }
    let metadata = member.field_metadata.into_iter().map(|field| {
        let rounding = wire::VersionRounding::try_from(field.rounding).map_err(command_error)?;
        Ok((field.key.to_string(), VersionFieldMetadata { currency: field.currency, rounding: Number(rounding) }))
    }).collect::<Result<BTreeMap<_, _>, String>>()?;
    let relations = member.relations.into_iter().map(|link| {
        let captured = link.captured_at.map(wire::record_instant).transpose()?;
        Ok(VersionRelation {
            key: Wire(link.key),
            column: link.column,
            index: link.member_index,
            incoming: link.incoming,
            baseline: link.baseline,
            captured_at: captured.map(|at| at.to_string()),
        })
    }).collect::<Result<Vec<_>, String>>()?;
    let captured = member.captured_at.map(wire::record_instant).transpose()?;
    let overrides = member.overrides.into_iter().map(|item| {
        let source = wire::OverrideSource::try_from(item.source).map_err(command_error)?;
        if source == wire::OverrideSource::Unspecified {
            return Err("Missing manual value source".to_owned());
        }
        Ok(VersionOverride {
            column: item.column,
            source: Number(source),
            expected: item.expected_value,
            actual: item.actual_value,
            at: item.overridden_at,
            by: item.overridden_by,
        })
    }).collect::<Result<Vec<_>, String>>()?;
    Ok(VersionMember {
        table_id: Wire(member.table_id),
        table: member.table_name,
        id: Wire(member.row_id),
        revision: Wire(member.record_revision),
        label: member.label,
        baseline: member.baseline,
        captured_at: captured.map(|at| at.to_string()),
        metadata,
        fields: each(member.fields)?,
        movements: each(member.movements)?,
        postings: each(member.postings)?,
        overrides,
        relations,
        calculations: member.calculations.into_iter().map(|calc| VersionCalculation {
            key: Wire(calc.key),
            column: calc.column,
            formula: calc.formula,
            inputs: calc.contributor_indices,
        }).collect(),
    })
}

/// A version as it was opened from one of its members. `index` is the place of that one.
#[derive(serde::Serialize)]
pub struct NamedVersion {
    index: u32,
    members: Vec<VersionMember>,
}

#[tauri::command]
pub async fn read_named_version(
    state: State<'_, AppState>, profile: String, table: String, id: String, version_id: String,
) -> Result<NamedVersion, String> {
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
    Ok(NamedVersion { index, members: version_graph(graph)? })
}

#[tauri::command]
pub async fn read_document_sources(
    state: State<'_, AppState>, profile: String, document_id: DocumentId, document_revision: DocumentRevision,
) -> Result<Vec<VersionMember>, String> {
    use common::proto::kompress::document_data::document_data_service_client::DocumentDataServiceClient;
    let client = connection(&state)?;
    let args = crate::commands::documents::revision_ref(profile, document_id, document_revision);
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let graph = DocumentDataServiceClient::new(client.channel.clone())
        .max_decoding_message_size(32 * 1024 * 1024).get_document_sources(request)
        .await.map_err(command_error)?.into_inner();
    version_graph(graph)
}

fn version_graph(graph: wire::RecordVersionGraph) -> Result<Vec<VersionMember>, String> {
    let count = graph.members.len();
    if count == 0 { return Err("Missing version root".into()); }
    graph.members.into_iter().map(|member| version_member(member, count)).collect()
}

/// What makes a version of a record of the table. The next save names the revision it was read at.
#[derive(serde::Serialize)]
pub struct VersionPolicy {
    revision: Wire<i64>,
    script: String,
    buttons: Vec<String>,
    manual: bool,
}

impl From<wire::RecordVersionPolicy> for VersionPolicy {
    fn from(policy: wire::RecordVersionPolicy) -> Self {
        Self {
            revision: Wire(policy.revision),
            script: policy.script,
            buttons: policy.buttons,
            manual: policy.manual,
        }
    }
}

#[tauri::command]
pub async fn get_record_version_policy(
    state: State<'_, AppState>, profile: String, table: String,
) -> Result<VersionPolicy, String> {
    let client = connection(&state)?;
    let args = wire::GetRecordVersionPolicyRequest { profile_name: profile, table_name: table };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let policy = TablesDataClient::new(client.channel.clone()).get_record_version_policy(request)
        .await.map_err(command_error)?.into_inner();
    Ok(policy.into())
}

#[tauri::command]
pub async fn set_record_version_policy(
    state: State<'_, AppState>, profile: String, table: String, expected_revision: String,
    manual: bool, buttons: Vec<String>, script: String,
) -> Result<VersionPolicy, String> {
    let client = connection(&state)?;
    let args = wire::SetRecordVersionPolicyRequest {
        profile_name: profile, table_name: table, expected_revision: policy_revision(&expected_revision)?,
        manual, buttons, script,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let policy = TablesDataClient::new(client.channel.clone()).set_record_version_policy(request)
        .await.map_err(command_error)?.into_inner();
    Ok(policy.into())
}

/// Zero is the revision of a table that has no policy yet.
fn policy_revision(value: &str) -> Result<i64, String> {
    value.parse().ok().filter(|revision| *revision >= 0)
        .ok_or_else(|| format!("Invalid version policy revision: {value}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn version_policy_json(policy: wire::RecordVersionPolicy) -> Value {
        serde_json::to_value(VersionPolicy::from(policy)).unwrap()
    }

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
        let row = serde_json::to_value(VersionInfo::try_from(item).unwrap()).unwrap();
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
        let row = serde_json::to_value(version_member(member.clone(), 2).unwrap()).unwrap();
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
