pub mod actions;
pub mod copied_fields;
pub mod duplicate;
pub mod ledger_correction;
pub mod history;

use crate::state::AppState;
use common::proto::kompress::common::{CellValue, CellWrite};
use common::proto::kompress::table_structure::TableStructureResponse;
use std::collections::HashMap;
use common::grpc_error::{
    AFFECTED_PROFILES_METADATA_KEY, ERROR_REASON_METADATA_KEY, RATE_REVIEW_REQUIRED_REASON, RATE_SELECTION_REQUIRED_REASON,
    ROW_STALE_REASON, VERSIONED_UPDATE_CONFIRMATION_REASON,
};
use tauri::State;

#[tauri::command]
pub async fn get_record_at_position(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    position: i32,
) -> Result<serde_json::Value, String> {
    if position <= 0 {
        return Err("Record position must be positive".into());
    }
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let response = client
        .get_table_data_by_position(profile_name, table_name, position)
        .await
        .map_err(crate::commands::command_error)?;
    record_response_json(response)
}

fn parse_navigation_mode(
    value: &str,
) -> Result<common::proto::kompress::tables_data::RowNavigationMode, String> {
    kompress_app::navigation::UnfilteredNavigationMode::parse(value)
        .map(Into::into)
        .ok_or_else(|| format!("Unknown record navigation mode: {value}"))
}

fn parse_record_id(value: &str) -> Result<i64, String> {
    value
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid record ID: {value}"))
}

fn record_command_error(error: anyhow::Error) -> String {
    if let Some(status) = error
        .chain()
        .find_map(|cause| cause.downcast_ref::<tonic::Status>())
    {
        let reason = status
            .metadata()
            .get(ERROR_REASON_METADATA_KEY)
            .and_then(|value| value.to_str().ok());
        // Saving a row other profiles use needs their confirmation; the form asks and saves again with them.
        if reason == Some(VERSIONED_UPDATE_CONFIRMATION_REASON) {
            let affected_profiles: Vec<&str> = status
                .metadata()
                .get(AFFECTED_PROFILES_METADATA_KEY)
                .and_then(|value| value.to_str().ok())
                .map(|profiles| profiles.split(',').filter(|profile| !profile.is_empty()).collect())
                .unwrap_or_default();
            return serde_json::json!({
              "kind": VERSIONED_UPDATE_CONFIRMATION_REASON,
              "code": "FailedPrecondition",
              "message": status.message(),
              "affected_profiles": affected_profiles,
            })
            .to_string();
        }
        for kind in [ROW_STALE_REASON, RATE_SELECTION_REQUIRED_REASON, RATE_REVIEW_REQUIRED_REASON] {
            if reason == Some(kind) {
                return serde_json::json!({
                  "kind": kind,
                  "code": "FailedPrecondition",
                  "message": status.message(),
                })
                .to_string();
            }
        }
    }
    crate::commands::command_error(error)
}

fn json_with_string_field<T: serde::Serialize>(
    response: T,
    field: &str,
) -> Result<serde_json::Value, String> {
    let mut value = record_response_json(response)?;
    let number = value.get(field).and_then(serde_json::Value::as_i64);
    if let (Some(number), Some(object)) = (number, value.as_object_mut()) {
        object.insert(
            field.to_owned(),
            serde_json::Value::String(number.to_string()),
        );
    }
    Ok(value)
}

pub(super) fn stringify_field_sources(states: &mut serde_json::Value) {
    if let Some(fields) = states.as_object_mut() {
        for state in fields.values_mut() {
            if let Some(id) = state.get("source_id").and_then(serde_json::Value::as_i64) {
                state["source_id"] = id.to_string().into();
            }
        }
    }
}

pub(super) fn affected_records_json(
    records: Vec<common::proto::kompress::tables_data::AffectedRecord>,
) -> Result<Vec<serde_json::Value>, String> {
    records.into_iter().map(|record| {
        let mut states = serde_json::to_value(record.field_states).map_err(crate::commands::command_error)?;
        stringify_field_sources(&mut states);
        Ok(serde_json::json!({
            "table_name": record.table_name,
            "id": record.id.to_string(),
            "row_revision": record.row_revision.to_string(),
            "field_states": states,
            "changes": duplicate::value_changes(record.changes)?,
            "waiting_amounts": record.waiting_amounts,
        }))
    }).collect()
}

fn record_response_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    let row = if value.get("row").is_some() {
        value.get_mut("row").ok_or("Missing row")?
    } else {
        &mut value
    };
    if let Some(states) = row.get_mut("field_states") {
        stringify_field_sources(states);
    }
    if let Some(records) = row.get_mut("affected_records") {
        let affected = serde_json::from_value(records.take()).map_err(crate::commands::command_error)?;
        *records = serde_json::Value::Array(affected_records_json(affected)?);
    }
    for key in ["row_revision", "row_version"] {
        if let Some(number) = row.get(key).and_then(serde_json::Value::as_i64) {
            row[key] = number.to_string().into();
        }
    }
    if let Some(records) = row
        .get_mut("module_records")
        .and_then(serde_json::Value::as_array_mut)
    {
        for record in records {
            if let Some(id) = record.get("record_id").and_then(serde_json::Value::as_i64) {
                record["record_id"] = id.to_string().into();
            }
        }
    }
    if let Some(groups) = row
        .pointer_mut("/owned_children/groups")
        .and_then(serde_json::Value::as_array_mut)
    {
        for group in groups {
            let Some(rows) = group.get_mut("rows").and_then(serde_json::Value::as_array_mut) else {
                continue;
            };
            for child in rows {
                for key in ["id", "version"] {
                    if let Some(number) = child.get(key).and_then(serde_json::Value::as_i64) {
                        child[key] = number.to_string().into();
                    }
                }
            }
        }
    }
    if let Some(links) = row
        .get_mut("resolved_links")
        .and_then(serde_json::Value::as_object_mut)
    {
        for link in links.values_mut() {
            stringify_link_versions(link);
        }
    }
    Ok(value)
}

pub(super) fn stringify_link_versions(link: &mut serde_json::Value) {
    if let Some(id) = link.get("id").and_then(serde_json::Value::as_i64) {
        link["id"] = serde_json::Value::String(id.to_string());
    }
    for key in ["saved", "newer"] {
        if let Some(version) = link
            .get(key)
            .and_then(|item| item.get("version"))
            .and_then(serde_json::Value::as_i64)
        {
            link[key]["version"] = serde_json::Value::String(version.to_string());
        }
    }
}

fn take_link_selections(
    data: &mut serde_json::Value,
) -> Result<std::collections::HashMap<String, (i64, i64)>, String> {
    let object = data.as_object_mut().ok_or("data must be object")?;
    let mut selections = std::collections::HashMap::new();
    for (name, selection) in object.iter() {
        let Some(fields) = selection.as_object() else {
            continue;
        };
        if fields.len() != 2 || !fields.contains_key("id") || !fields.contains_key("version") {
            return Err(format!(
                "Link '{name}' selection must contain exactly id and version"
            ));
        }
        let positive = |key: &str| -> Result<i64, String> {
            let value = fields.get(key).and_then(|value| {
                value.as_str().and_then(|value| value.parse::<i64>().ok())
                    .or_else(|| value.as_i64())
            }).filter(|value| *value > 0);
            value.ok_or_else(|| format!("Link '{name}' {key} must be a positive integer"))
        };
        let selected = (positive("id")?, positive("version")?);
        selections.insert(name.clone(), selected);
    }
    for name in selections.keys() {
        object.remove(name);
    }
    Ok(selections)
}

pub(super) async fn prepare_record(
    state: &AppState,
    client: &mut crate::grpc::GrpcClient,
    profile_name: String,
    table_name: String,
    mut data: serde_json::Value,
) -> Result<common::proto::kompress::tables_data::PostTableDataRequest, String> {
    let modes = take_value_writes(&mut data)?;
    let (values, _) = prepare_record_values(state, client, &profile_name, &table_name, data).await?;
    Ok(common::proto::kompress::tables_data::PostTableDataRequest {
        profile_name,
        table_name,
        data: attach_value_writes(values, modes)?,
    })
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum ValueWrite {
    Manual,
    Automatic,
}

/// Manual values go through ordinary field conversion. Automatic has no value.
fn take_value_writes(
    data: &mut serde_json::Value,
) -> Result<Vec<(String, ValueWrite)>, String> {
    let object = data.as_object_mut().ok_or("data must be object")?;
    let mut modes = Vec::new();
    for (name, value) in object.iter_mut() {
        let Some(input) = value.as_object_mut().filter(|input| input.contains_key("mode")) else {
            continue;
        };
        let mode = serde_json::from_value(input.remove("mode").unwrap()).map_err(|error| error.to_string())?;
        match mode {
            ValueWrite::Manual if input.len() == 1 && input.contains_key("value") => {
                *value = input.remove("value").unwrap();
            }
            ValueWrite::Automatic if input.is_empty() => {}
            _ => return Err(format!("Invalid override input '{name}'")),
        }
        modes.push((name.clone(), mode));
    }
    for (name, mode) in &modes {
        if !matches!(mode, ValueWrite::Manual) {
            object.remove(name);
        }
    }
    Ok(modes)
}

fn attach_value_writes(
    mut values: HashMap<String, CellValue>,
    modes: Vec<(String, ValueWrite)>,
) -> Result<HashMap<String, CellWrite>, String> {
    let mut writes = HashMap::with_capacity(values.len());
    for (name, mode) in modes {
        let write = match mode {
            ValueWrite::Manual => CellWrite::manual(values.remove(&name)
                .ok_or_else(|| format!("Missing override input '{name}'"))?),
            ValueWrite::Automatic => CellWrite::automatic(),
        };
        writes.insert(name, write);
    }
    writes.extend(values.into_iter().map(|(name, value)| (name, CellWrite::from(value))));
    Ok(writes)
}

/// The row against the structure its table was opened with. When that does
/// not fit, the structure may have changed since, so it is asked for again once.
pub(super) async fn prepare_record_values(
    state: &AppState,
    client: &mut crate::grpc::GrpcClient,
    profile_name: &str,
    table_name: &str,
    data: serde_json::Value,
) -> Result<(HashMap<String, CellValue>, TableStructureResponse), String> {
    let scope = state.session_scope(client)?;
    if let Some(schema) = state.table_structures.get(&scope, profile_name, table_name) {
        if let Ok(values) = record_values(table_name, data.clone(), &schema) {
            return Ok((values, schema));
        }
        state.table_structures.evict(profile_name, table_name);
    }
    let schema = state.fetch_table_structure(client, profile_name, table_name).await?;
    let values = record_values(table_name, data, &schema)?;
    Ok((values, schema))
}

fn record_values(
    table_name: &str,
    mut data: serde_json::Value,
    schema: &TableStructureResponse,
) -> Result<HashMap<String, CellValue>, String> {
    let selections = take_link_selections(&mut data)?;
    let mut raw = json_to_string_map(data)?;
    for column in &schema.columns {
        use common::field_type::FieldType;
        // Only columns the save carries: system columns such as id have no field type.
        let Some(value) = raw.get_mut(&column.name).filter(|value| !value.is_empty()) else {
            continue;
        };
        let field_type = FieldType::parse(&column.field_type).map_err(|error| error.to_string())?;
        if common::account_number::is_account_number_column(&field_type, &column.generated_from) {
            *value = super::accounting::normalize_account_number(value.clone())?;
        }
    }
    if table_name == "post_lines" {
        if let Some(value) = raw.get_mut("account").filter(|value| !value.is_empty()) {
            *value = super::accounting::normalize_account_number(value.clone())?;
        }
    }
    if table_name == "carryover_conditions" && raw.get("attribute").is_some_and(|value| value == "account") {
        if let Some(value) = raw.get_mut("value") {
            *value = super::accounting::normalize_account_number(value.clone())?;
        }
    }
    let mut map = kompress_app::value::convert_and_validate_data(&raw, schema)
        .map_err(crate::commands::command_error)?;
    for (name, (id, version)) in selections {
        let column = schema.columns.iter().find(|column| column.name == name)
            .ok_or_else(|| format!("Unknown column '{name}'"))?;
        let field_type = common::field_type::FieldType::parse(&column.field_type)
            .map_err(|error| error.to_string())?;
        if !matches!(field_type, common::field_type::FieldType::Link(_))
            || column.cell_kind != common::proto::kompress::common::CellKind::Link as i32 {
            return Err(format!("Column '{name}' is not a link"));
        }
        map.insert(name, kompress_app::value::accepted_link_value(id, version)?);
    }
    Ok(map)
}

/// A save the server refuses may have been made against a structure changed
/// since it was remembered, so the next save asks for the structure again.
pub(super) fn forget_refused_structure(
    state: &AppState,
    profile_name: &str,
    table_name: &str,
    error: &anyhow::Error,
) {
    let refused = error
        .chain()
        .filter_map(|cause| cause.downcast_ref::<tonic::Status>())
        .any(|status| matches!(status.code(), tonic::Code::InvalidArgument | tonic::Code::FailedPrecondition));
    if refused {
        state.table_structures.evict(profile_name, table_name);
    }
}

fn refused_save_error(
    state: &AppState,
    profile_name: &str,
    table_name: &str,
    status: tonic::Status,
) -> String {
    let error = status.into();
    forget_refused_structure(state, profile_name, table_name, &error);
    record_command_error(error)
}

#[tauri::command]
pub async fn get_last_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    navigation_mode: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_last_table_data(
            profile_name,
            table_name,
            parse_navigation_mode(&navigation_mode)?,
        )
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_field(resp, "last_id")
}

#[tauri::command]
pub async fn get_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    id: String,
) -> Result<serde_json::Value, String> {
    let id = parse_record_id(&id)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_table_data(profile_name, table_name, id)
        .await
        .map_err(crate::commands::command_error)?;
    record_response_json(resp)
}

#[tauri::command]
pub async fn get_filtered_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    query: String,
    fields: Vec<super::search::SearchFieldInput>,
    offset: u32,
) -> Result<serde_json::Value, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let (must, linked, children) = super::search::field_constraints(&fields);
    let response = client
        .get_filtered_table_row(profile_name, table_name, query, must, linked, children, offset, None)
        .await
        .map_err(crate::commands::command_error)?;
    let navigation = response
        .navigation
        .as_ref()
        .ok_or("Server omitted filtered form navigation metadata")?;
    if navigation.mode != common::proto::kompress::tables_data::RowNavigationMode::Position as i32
        || navigation.current != u64::from(offset) + 1
        || navigation.current > navigation.total
    {
        return Err("Server returned invalid filtered form navigation metadata".into());
    }
    record_response_json(response)
}

#[tauri::command]
pub async fn count_child_records(
    state: State<'_, AppState>,
    profile_name: String,
    rows: Vec<(String, String, String)>,
) -> Result<serde_json::Value, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let counts = client.count_table_rows_batch(profile_name, rows).await;
    Ok(serde_json::Value::Array(
        counts
            .into_iter()
            .map(|count| match count {
                Ok(count) => serde_json::json!({ "count": count.to_string() }),
                Err(error) => serde_json::json!({ "error": error }),
            })
            .collect(),
    ))
}

#[tauri::command]
pub async fn get_record_for_navigation(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    id: String,
    navigation_mode: String,
) -> Result<serde_json::Value, String> {
    let id = parse_record_id(&id)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_table_data_for_navigation(
            profile_name,
            table_name,
            id,
            parse_navigation_mode(&navigation_mode)?,
        )
        .await
        .map_err(crate::commands::command_error)?;
    record_response_json(resp)
}

#[tauri::command]
pub async fn resolve_record_navigation_number(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    number: String,
) -> Result<serde_json::Value, String> {
    let navigation_mode = crate::commands::settings::effective_record_navigation(&format!(
        "{profile_name}/{table_name}"
    ))?;
    let mode = parse_navigation_mode(&navigation_mode)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = if navigation_mode == "id" {
        let id = parse_record_id(&number)?;
        if id <= 0 {
            return Err("Record ID must be greater than zero".into());
        }
        client
            .get_table_data_for_navigation(profile_name, table_name, id, mode)
            .await
    } else {
        let position = number
            .trim()
            .parse::<i32>()
            .map_err(|_| format!("Invalid record position: {number}"))?;
        if position <= 0 {
            return Err("Record position must be greater than zero".into());
        }
        client
            .get_table_data_by_position(profile_name, table_name, position)
            .await
    }
    .map_err(crate::commands::command_error)?;
    let resolved_id = resp
        .data
        .get("id")
        .cloned()
        .ok_or("Navigation lookup returned no record ID")?;
    let mut value = record_response_json(resp)?;
    let object = value
        .as_object_mut()
        .ok_or("Navigation lookup returned an invalid response")?;
    object.insert("resolved_id".into(), serde_json::Value::String(resolved_id));
    object.insert(
        "navigation_mode".into(),
        serde_json::Value::String(navigation_mode),
    );
    Ok(value)
}

#[tauri::command]
pub async fn get_adjacent_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    anchor_id: String,
    direction: i32,
    navigation_mode: String,
    anchor_position: u64,
) -> Result<serde_json::Value, String> {
    let anchor_id = parse_record_id(&anchor_id)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let dir = if direction < 0 {
        common::proto::kompress::tables_data::RowIdDirection::Previous
    } else {
        common::proto::kompress::tables_data::RowIdDirection::Next
    };
    let resp = client
        .get_adjacent_table_data(
            profile_name,
            table_name,
            anchor_id,
            dir,
            parse_navigation_mode(&navigation_mode)?,
            anchor_position,
        )
        .await
        .map_err(crate::commands::command_error)?;
    record_response_json(resp)
}

#[tauri::command]
pub async fn get_record_count(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<u64, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    client
        .get_table_data_count(profile_name, table_name)
        .await
        .map_err(crate::commands::command_error)
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct SaveOperation {
    id: String,
    created_at: String,
}

#[tauri::command]
pub async fn create_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    data: serde_json::Value,
    pricing_choices: Option<Vec<super::pricing::ChoiceInput>>,
    operation: Option<SaveOperation>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let row = prepare_record(&state, &mut client, profile_name.clone(), table_name.clone(), data).await?;
    let operation = match operation {
        Some(operation) => crate::grpc::PostOperation {
            idempotency_key: operation.id.parse().map_err(crate::commands::command_error)?,
            created_at: operation
                .created_at
                .parse()
                .map_err(crate::commands::command_error)?,
        },
        None => crate::grpc::PostOperation::new(),
    };
    let resp = if let Some(choices) = pricing_choices {
        let mut pricing = common::proto::kompress::pricing::pricing_client::PricingClient::new(
            client.channel.clone(),
        );
        let mut request = kompress_app::transport::authenticated_request(
            client.auth_token.as_deref(),
            common::proto::kompress::pricing::PostPricedRecordRequest {
                row: Some(row),
                choices: super::pricing::choices(choices)?,
            },
        )
        .map_err(crate::commands::command_error)?;
        operation
            .add_metadata(&mut request)
            .map_err(crate::commands::command_error)?;
        pricing
            .post_priced_record(request)
            .await
            .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?
            .into_inner()
    } else {
        let mut tables =
            common::proto::kompress::tables_data::tables_data_client::TablesDataClient::new(
                client.channel.clone(),
            );
        let mut request =
            kompress_app::transport::authenticated_request(client.auth_token.as_deref(), row)
                .map_err(crate::commands::command_error)?;
        operation
            .add_metadata(&mut request)
            .map_err(crate::commands::command_error)?;
        tables
            .post_table_data(request)
            .await
            .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?
            .into_inner()
    };
    json_with_string_field(resp, "inserted_id")
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordChangeGuard {
    owner: Option<OwnerDestination>,
    preview_token: Option<String>,
    #[serde(default)]
    refresh_rate_columns: Vec<String>,
}

#[derive(serde::Deserialize)]
struct OwnerDestination {
    id: String,
    revision: String,
}

pub(super) fn change_preview_json(
    preview: common::proto::kompress::tables_data::RecordChangePreview,
) -> Result<serde_json::Value, String> {
    Ok(serde_json::json!({
        "preview_token": preview.preview_token,
        "affected_records": affected_records_json(preview.affected_records)?,
        "unlisted_records": preview.unlisted_records,
        "dependencies": preview.dependencies.into_iter().map(|edge| serde_json::json!({
            "table_name": edge.table_name, "id": edge.id.to_string(), "column": edge.column,
            "input_table": edge.input_table, "input_id": edge.input_id.to_string(), "input_column": edge.input_column,
        })).collect::<Vec<_>>(),
        "conversions": super::rates::conversion_changes_json(&preview.conversions)?,
        "refreshed_sources": preview.refreshed_sources.into_iter().map(|source| serde_json::json!({
            "column": source.column,
            "source_id": source.source_id.to_string(),
            "before_version": source.before_version.to_string(),
            "after_version": source.after_version.to_string(),
            "before_entry_id": source.before_entry_id.map(|id| id.to_string()),
            "after_entry_id": source.after_entry_id.map(|id| id.to_string()),
        })).collect::<Vec<_>>(),
        "underlying_copies": duplicate::value_changes(preview.underlying_copies)?,
        "changes": duplicate::value_changes(preview.changes)?,
        "ledgers": ledger_correction::ledger_json(preview.ledgers)?,
    }))
}

#[tauri::command]
pub async fn update_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    id: String,
    data: serde_json::Value,
    expected_revision: String,
    expected_affected_profiles: Option<Vec<String>>,
    pricing_choices: Option<Vec<super::pricing::ChoiceInput>>,
    change_review: Option<RecordChangeGuard>,
) -> Result<serde_json::Value, String> {
    let expected_revision = parse_record_id(&expected_revision)?;
    let preview = change_review.as_ref().is_some_and(|guard| guard.preview_token.is_none());
    let change_review = change_review.map(|guard| -> Result<_, String> {
        Ok(common::proto::kompress::tables_data::RecordChangeReview {
            owner: guard.owner.map(|owner| -> Result<_, String> {
                Ok(common::proto::kompress::tables_data::OwnerDestination {
                    id: parse_record_id(&owner.id)?,
                    revision: parse_record_id(&owner.revision)?,
                })
            }).transpose()?,
            expected_values: Default::default(),
            preview_token: guard.preview_token.unwrap_or_default(),
            refresh_rate_columns: guard.refresh_rate_columns,
        })
    }).transpose()?;
    let id = parse_record_id(&id)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let row = prepare_record(&state, &mut client, profile_name.clone(), table_name.clone(), data).await?;
    let map = row.data;
    let row = common::proto::kompress::tables_data::PutTableDataRequest {
        profile_name: profile_name.clone(),
        table_name: table_name.clone(),
        id,
        data: map,
        expected_revision,
    };
    let response = if let Some(choices) = pricing_choices {
        let mut pricing = common::proto::kompress::pricing::pricing_client::PricingClient::new(
            client.channel.clone(),
        );
        let request = kompress_app::transport::authenticated_request(
            client.auth_token.as_deref(),
            common::proto::kompress::pricing::PutPricedRecordRequest {
                change_review,
                row: Some(row),
                choices: super::pricing::choices(choices)?,
                confirmed: expected_affected_profiles.is_some(),
                expected_affected_profiles: expected_affected_profiles.unwrap_or_default(),
            },
        )
        .map_err(crate::commands::command_error)?;
        if preview {
            let response = pricing.preview_priced_record_change(request).await
                .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?;
            return change_preview_json(response.into_inner());
        }
        pricing
            .put_priced_record(request)
            .await
            .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?
            .into_inner()
    } else {
        let mut tables =
            common::proto::kompress::tables_data::tables_data_client::TablesDataClient::new(
                client.channel.clone(),
            );
        if expected_affected_profiles.is_some() || change_review.is_some() {
            let request = kompress_app::transport::authenticated_request(
                client.auth_token.as_deref(),
                common::proto::kompress::tables_data::PutTableDataConfirmedRequest {
                    update: Some(row),
                    change_review,
                    expected_affected_profiles: expected_affected_profiles.unwrap_or_default(),
                },
            )
            .map_err(crate::commands::command_error)?;
            if preview {
                let response = tables.preview_record_change(request).await
                    .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?;
                return change_preview_json(response.into_inner());
            }
            tables
                .put_table_data_confirmed(request)
                .await
                .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?
                .into_inner()
        } else {
            let request =
                kompress_app::transport::authenticated_request(client.auth_token.as_deref(), row)
                    .map_err(crate::commands::command_error)?;
            tables
                .put_table_data(request)
                .await
                .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?
                .into_inner()
        }
    };
    let mut result = record_response_json(&response)?;
    result["updated_id"] = response.updated_id.to_string().into();
    Ok(result)
}

#[tauri::command]
pub async fn get_record_update_impact(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    id: String,
) -> Result<Vec<String>, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let response = client
        .get_table_update_impact(
            common::proto::kompress::tables_data::TableUpdateImpactRequest {
                profile_name,
                table_name,
                id: parse_record_id(&id)?,
            },
        )
        .await
        .map_err(crate::commands::command_error)?;
    Ok(response.affected_profiles)
}

#[tauri::command]
pub async fn delete_record(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    record_id: String,
    expected_revision: String,
) -> Result<serde_json::Value, String> {
    let record_id = parse_record_id(&record_id)?;
    let expected_revision = parse_record_id(&expected_revision)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let mut tables = common::proto::kompress::tables_data::tables_data_client::TablesDataClient::new(
        client.channel.clone(),
    );
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        common::proto::kompress::tables_data::DeleteTableDataRequest {
            profile_name,
            table_name,
            record_id,
            expected_revision,
        },
    )
    .map_err(crate::commands::command_error)?;
    let resp = tables
        .delete_table_data(request)
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    record_response_json(resp)
}

#[tauri::command]
pub async fn preview_lookup_restore(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    ids: Vec<String>,
) -> Result<serde_json::Value, String> {
    lookup_restore_request(&state, profile, table, ids, None).await
}

#[tauri::command]
pub async fn restore_lookups(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    ids: Vec<String>,
    preview_token: String,
) -> Result<serde_json::Value, String> {
    lookup_restore_request(&state, profile, table, ids, Some(preview_token)).await
}

async fn lookup_restore_request(
    state: &AppState,
    profile_name: String,
    table_name: String,
    ids: Vec<String>,
    preview_token: Option<String>,
) -> Result<serde_json::Value, String> {
    use common::proto::kompress::tables_data::{LookupRestoreRequest, tables_data_client::TablesDataClient};
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let mut tables = TablesDataClient::new(client.channel.clone());
    let apply = preview_token.is_some();
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        LookupRestoreRequest {
            profile_name,
            table_name,
            ids: ids.iter().map(|id| parse_record_id(id)).collect::<Result<_, _>>()?,
            preview_token: preview_token.unwrap_or_default(),
        },
    )
    .map_err(crate::commands::command_error)?;
    let response = if apply {
        tables.restore_lookups(request).await
    } else {
        tables.preview_lookup_restore(request).await
    }
    .map_err(crate::commands::command_error)?
    .into_inner();
    lookup_restore_json(response)
}

/// Keep the protobuf variant through the webview boundary. JavaScript
/// numbers cannot represent all signed 64-bit values or row identities.
fn cell_json(cell: Option<&common::proto::kompress::common::CellValue>) -> serde_json::Value {
    use common::proto::kompress::common::cell_value::Kind;
    use serde_json::{Value, json};
    match cell.and_then(|cell| cell.kind.as_ref()) {
        None => Value::Null,
        Some(Kind::Integer(value)) => json!({ "Integer": value.to_string() }),
        Some(Kind::Link(link)) => json!({ "Link": {
            "id": link.id.to_string(),
            "version": link.version.map(|version| version.to_string()),
        }}),
        Some(value) => json!(value),
    }
}

fn field_kind(raw: i32) -> Result<common::proto::kompress::tables_data::RecordFieldKind, String> {
    use common::proto::kompress::tables_data::RecordFieldKind;
    match RecordFieldKind::try_from(raw) {
        Ok(RecordFieldKind::Unspecified) | Err(_) => Err(format!("Invalid record field kind {raw}")),
        Ok(kind) => Ok(kind),
    }
}

fn lookup_restore_json(
    response: common::proto::kompress::tables_data::LookupRestoreResponse,
) -> Result<serde_json::Value, String> {
    let rows = response.rows.into_iter().map(|row| {
        let changes = row.changes.iter().map(|change| Ok(serde_json::json!({
            "column": change.column, "field_type": field_kind(change.field_type)?,
            "before": cell_json(change.before.as_ref()), "after": cell_json(change.after.as_ref()),
            "before_label": change.before_label, "after_label": change.after_label,
        }))).collect::<Result<Vec<_>, String>>()?;
        Ok(serde_json::json!({
            "table_name": row.table_name, "id": row.id.to_string(), "changes": changes,
        }))
    }).collect::<Result<Vec<_>, String>>()?;
    Ok(serde_json::json!({
        "rows": rows,
        "preview_token": response.preview_token,
        "skipped_count": response.skipped_count,
    }))
}

#[tauri::command]
pub async fn get_record_version(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    id: String,
    version: String,
) -> Result<serde_json::Value, String> {
    let id = parse_record_id(&id)?;
    let version = version
        .parse::<i64>()
        .ok()
        .filter(|value| *value > 0)
        .ok_or_else(|| format!("Invalid record version: {version}"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_table_data_version(profile_name, table_name, id, version)
        .await
        .map_err(crate::commands::command_error)?;
    record_response_json(resp)
}

fn json_to_string_map(
    v: serde_json::Value,
) -> Result<std::collections::HashMap<String, String>, String> {
    let obj = v.as_object().ok_or("data must be object")?;
    let mut out = std::collections::HashMap::new();
    for (k, val) in obj {
        let raw = match val {
            serde_json::Value::String(value) => value.clone(),
            serde_json::Value::Number(value) => value.to_string(),
            serde_json::Value::Bool(value) => value.to_string(),
            serde_json::Value::Null => String::new(),
            _ => return Err(format!("Record field '{k}' must be a scalar value")),
        };
        out.insert(k.clone(), raw);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::{ERROR_REASON_METADATA_KEY, ROW_STALE_REASON, record_command_error};

    #[test]
    fn value_writes_preserve_typed_values_and_link_selections() {
        use common::proto::kompress::common::{CellKind, CellWrite, cell_value::Kind, cell_write::Operation};
        use common::proto::kompress::table_structure::{TableColumn, TableStructureResponse};
        let schema = TableStructureResponse { columns: [
            ("quantity", "int", CellKind::Integer),
            ("discount", "int", CellKind::Integer),
            ("batch", "text", CellKind::Text),
            ("link", "link(products)", CellKind::Link),
        ].into_iter().map(|(name, field_type, cell_kind)| TableColumn {
            name: name.into(), field_type: field_type.into(), cell_kind: cell_kind as i32, ..Default::default()
        }).collect() };
        let mut data = serde_json::json!({
            "quantity": "3",
            "discount": {"mode": "manual", "value": "15"},
            "batch": {"mode": "manual", "value": ""},
            "price": {"mode": "automatic"},
            "link": {"mode": "manual", "value": {"id": "9223372036854775807", "version": "2"}},
        });
        let modes = super::take_value_writes(&mut data).unwrap();
        let values = super::record_values("lines", data, &schema).unwrap();
        let writes = super::attach_value_writes(values, modes).unwrap();
        assert_eq!(writes["quantity"].plain_value().unwrap().kind, Some(Kind::Integer(3)));
        assert!(matches!(&writes["batch"].operation, Some(Operation::Manual(cell)) if matches!(cell.kind, Some(Kind::Empty(_)))));
        assert_eq!(writes["price"], CellWrite::automatic());
        assert!(matches!(&writes["discount"].operation, Some(Operation::Manual(cell)) if cell.kind == Some(Kind::Integer(15))));
        let link = common::cell_input::accepted_link_value(i64::MAX, 2).unwrap();
        assert_eq!(writes["link"], CellWrite::manual(link));
        for invalid in [
            serde_json::json!({"price": {"mode": "reset"}}),
            serde_json::json!({"price": {"mode": "automatic", "value": "5"}}),
            serde_json::json!({"price": {"mode": "manual"}}),
            serde_json::json!({"price": {"mode": "omitted"}}),
        ] {
            assert!(super::take_value_writes(&mut invalid.clone()).is_err());
        }
    }

    #[test]
    fn record_writes_keep_full_width_revisions_on_the_bridge() {
        use common::proto::kompress::tables_data::{PostTableDataResponse, PutTableDataResponse};
        let created = super::json_with_string_field(PostTableDataResponse {
            inserted_id: i64::MAX, row_revision: i64::MAX - 1, ..Default::default()
        }, "inserted_id").unwrap();
        assert_eq!(created["row_revision"], (i64::MAX - 1).to_string());
        assert_eq!(created["inserted_id"], i64::MAX.to_string());
        let updated = super::record_response_json(PutTableDataResponse {
            row_revision: i64::MAX, ..Default::default()
        }).unwrap();
        assert_eq!(updated["row_revision"], i64::MAX.to_string());
    }

    #[test]
    fn affected_rows_keep_revisions_and_waiting_sources_exact() {
        use common::proto::kompress::tables_data::{AffectedRecord, FieldState, RecordChangePreview, ValueState};
        let row = AffectedRecord {
            id: i64::MAX, row_revision: i64::MAX - 1,
            field_states: [("Due".into(), FieldState {
                state: ValueState::Waiting.into(), source_id: i64::MAX - 2,
                ..Default::default()
            })].into_iter().collect(),
            waiting_amounts: 2,
            ..Default::default()
        };
        let preview = super::change_preview_json(RecordChangePreview {
            dependencies: vec![common::proto::kompress::tables_data::ChangeDependency {
                id: i64::MAX, input_id: i64::MAX - 3, ..Default::default()
            }],
            affected_records: vec![row.clone()], unlisted_records: 3, ..Default::default()
        }).unwrap();
        let response = super::record_response_json(common::proto::kompress::tables_data::PutTableDataResponse {
            affected_records: vec![row], ..Default::default()
        }).unwrap();
        assert_eq!(preview["affected_records"], response["affected_records"]);
        let record = &preview["affected_records"][0];
        assert_eq!(record["id"], i64::MAX.to_string());
        assert_eq!(record["row_revision"], (i64::MAX - 1).to_string());
        assert_eq!(record["field_states"]["Due"]["source_id"], (i64::MAX - 2).to_string());
        assert_eq!(record["waiting_amounts"], 2);
        assert_eq!(preview["unlisted_records"], 3);
        assert_eq!(preview["dependencies"][0]["id"], i64::MAX.to_string());
        assert_eq!(preview["dependencies"][0]["input_id"], (i64::MAX - 3).to_string());
    }

    #[test]
    fn link_selections_are_separate_from_scalar_record_fields() {
        let mut data = serde_json::json!({
          "primary.link": { "id": "9223372036854775807", "version": "3" }, "note": "unchanged"
        });
        let selections = super::take_link_selections(&mut data).unwrap();
        assert_eq!(selections["primary.link"], (i64::MAX, 3));
        assert_eq!(
            super::json_to_string_map(data).unwrap()["note"],
            "unchanged"
        );
        for selection in [
            serde_json::json!({"id": "42"}),
            serde_json::json!({"id": "42", "version": 0}),
            serde_json::json!({"id": "42", "version": 2, "extra": true}),
        ] {
            assert!(
                super::take_link_selections(&mut serde_json::json!({"link": selection})).is_err()
            );
        }
    }

    #[test]
    fn conversion_review_preserves_owned_ids_and_exact_observations() {
        let value = super::change_preview_json(common::proto::kompress::tables_data::RecordChangePreview {
            conversions: vec![common::proto::kompress::tables_data::ConversionChange {
                id: i64::MAX,
                rate_column: "Invoice".into(),
                before_rate: Some(common::proto::kompress::exchange_rates::AcceptedRate {
                    custom_rate_record_id: Some(i64::MAX),
                    custom_rate_version: Some(9007199254740995),
                    ..Default::default()
                }),
                after: Some(common::proto::kompress::exchange_rates::ConversionEvidence {
                    official_observation_id: Some(9007199254740993),
                    ..Default::default()
                }),
                ..Default::default()
            }],
            ..Default::default()
        }).unwrap();
        assert_eq!(value["conversions"][0]["id"], i64::MAX.to_string());
        assert_eq!(value["conversions"][0]["after"]["official_observation_id"], "9007199254740993");
        assert_eq!(value["conversions"][0]["rate_column"], "Invoice");
        assert_eq!(value["conversions"][0]["before_rate"]["custom_rate_record_id"], i64::MAX.to_string());
        assert_eq!(value["conversions"][0]["before_rate"]["custom_rate_version"], "9007199254740995");
    }

    #[test]
    fn lookup_restore_preserves_ids_and_distinguishes_empty_text_from_null() {
        use common::proto::kompress::tables_data::{
            LookupRestoreChange, LookupRestoreResponse, LookupRestoreRow,
        };
        let value = super::lookup_restore_json(LookupRestoreResponse {
            preview_token: "reviewed".into(),
            skipped_count: 1,
            rows: vec![LookupRestoreRow {
                table_name: "Orders".into(),
                id: i64::MAX,
                changes: vec![LookupRestoreChange {
                    column: "Address".into(),
                    field_type: common::proto::kompress::tables_data::RecordFieldKind::Text.into(),
                    before: Some(common::proto::kompress::common::CellValue {
                        kind: Some(common::proto::kompress::common::cell_value::Kind::Empty(Default::default())),
                    }),
                    after: Some(common::proto::kompress::common::CellValue {
                        kind: Some(common::proto::kompress::common::cell_value::Kind::Text(String::new())),
                    }),
                    ..Default::default()
                }],
            }],
        }).unwrap();
        assert_eq!(value["rows"][0]["changes"][0]["field_type"], "text");
        assert!(super::field_kind(0).is_err());
        assert!(super::field_kind(i32::MAX).is_err());
        assert_eq!(value["rows"][0]["id"], i64::MAX.to_string());
        assert_eq!(value["rows"][0]["changes"][0]["before"], serde_json::json!({"Empty": {}}));
        assert_eq!(value["rows"][0]["changes"][0]["after"]["Text"], "");
        assert_eq!(value["preview_token"], "reviewed");
        assert_eq!(value["skipped_count"], 1);
    }

    #[test]
    fn owned_children_keep_exact_ids_versions_and_empty_groups() {
        use common::proto::kompress::tables_data::{
            GetTableDataResponse, OwnedChildGroup, OwnedChildren, OwnedChildVersion,
        };
        let version = GetTableDataResponse {
            row_version: i64::MAX,
            owned_children: Some(OwnedChildren {
                groups: vec![
                    OwnedChildGroup {
                        table_name: "Items".into(),
                        link_column: "Order".into(),
                        rows: vec![OwnedChildVersion { id: i64::MAX, version: i64::MAX - 1 }],
                    },
                    OwnedChildGroup {
                        table_name: "Notes".into(),
                        link_column: "Order".into(),
                        rows: vec![],
                    },
                ],
            }),
            ..Default::default()
        };
        let response = super::record_response_json(version).unwrap();
        assert_eq!(response["row_version"], i64::MAX.to_string());
        let groups = &response["owned_children"]["groups"];
        assert_eq!(groups[0]["rows"][0]["id"], i64::MAX.to_string());
        assert_eq!(groups[0]["rows"][0]["version"], (i64::MAX - 1).to_string());
        assert_eq!(groups[1]["rows"], serde_json::json!([]));
        let legacy = super::record_response_json(GetTableDataResponse::default()).unwrap();
        assert!(legacy["owned_children"].is_null());
    }

    #[test]
    fn linked_ids_and_versions_cross_the_browser_boundary_as_strings() {
        let response = super::record_response_json(serde_json::json!({"row": {"resolved_links": {
          "link": {"id": i64::MAX, "saved": {"version": 1}, "newer": {"version": 3}}
        }}}))
        .unwrap();
        let link = &response["row"]["resolved_links"]["link"];
        assert_eq!(link["id"], i64::MAX.to_string());
        assert_eq!(link["saved"]["version"], "1");
        assert_eq!(link["newer"]["version"], "3");
    }

    #[test]
    fn stale_status_is_serialized_for_the_record_ui() {
        let mut status = tonic::Status::failed_precondition("row changed");
        status.metadata_mut().insert(
            ERROR_REASON_METADATA_KEY,
            tonic::metadata::MetadataValue::from_static(ROW_STALE_REASON),
        );
        let encoded =
            record_command_error(anyhow::Error::new(status).context("PutTableData failed"));
        let value: serde_json::Value = serde_json::from_str(&encoded).expect("structured error");
        assert_eq!(value["kind"], ROW_STALE_REASON);
        assert_eq!(value["code"], "FailedPrecondition");
        assert_eq!(value["message"], "row changed");
    }
}
