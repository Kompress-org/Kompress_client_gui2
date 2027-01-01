pub mod actions;
pub mod copied_fields;
pub mod duplicate;
pub mod ledger_correction;
pub mod history;

use crate::state::AppState;
use common::domain::ReviewedLink;
use common::proto::kompress::common::{AcceptLink, CellValue, CellWrite, LinkValue, cell_value::Kind};
use common::proto::kompress::table_structure::TableStructureResponse;
use std::collections::HashMap;
use common::grpc_error::{REVIEW_REQUIRED_REASON, ROW_STALE_REASON};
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

pub(super) fn parse_record_id(value: &str) -> Result<i64, String> {
    value
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid record ID: {value}"))
}

/// A refusal the record form answers itself, by comparing with the saved record or
/// by showing a review. Only its kind differs, the status stays the one the server sent.
pub(super) fn record_command_error(error: anyhow::Error) -> String {
    let status = crate::commands::status_in(&error);
    let reason = status.and_then(crate::commands::error_reason);
    if let (Some(status), Some(kind @ (ROW_STALE_REASON | REVIEW_REQUIRED_REASON))) = (status, reason) {
        let mut value = crate::commands::grpc_error(status);
        value["kind"] = kind.into();
        return value.to_string();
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

fn record_response_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    let row = if value.get("row").is_some() {
        value.get_mut("row").ok_or("Missing row")?
    } else {
        &mut value
    };
    if let Some(number) = row.get("row_revision").and_then(serde_json::Value::as_i64) {
        row["row_revision"] = number.to_string().into();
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

fn stringify_position(position: &mut serde_json::Value) {
    if let Some(number) = position.get("revision").and_then(serde_json::Value::as_i64) {
        position["revision"] = number.to_string().into();
    }
    if let Some(links) = position.get_mut("links").and_then(serde_json::Value::as_object_mut) {
        for nested in links.values_mut() {
            stringify_position(nested);
        }
    }
}

pub(super) fn stringify_link_versions(link: &mut serde_json::Value) {
    if let Some(id) = link.get("id").and_then(serde_json::Value::as_i64) {
        link["id"] = serde_json::Value::String(id.to_string());
    }
    for key in ["saved", "newer", "baseline"] {
        if let Some(position) = link.get_mut(key) {
            stringify_position(position);
        }
    }
}

/// The values of one record as the form sends them, typed by the structure of its table.
#[derive(Debug, Default)]
pub(super) struct RecordValues {
    plain: HashMap<String, CellValue>,
    /// Links whose values the person reviewed. Accepting them is part of the write and never
    /// of the value, so a link that only points at a record cannot refresh it by accident.
    accepted: HashMap<String, ReviewedLink>,
}

impl RecordValues {
    fn into_writes(mut self, modes: Vec<(String, ValueWrite)>) -> Result<HashMap<String, CellWrite>, String> {
        let mut writes = HashMap::with_capacity(self.plain.len() + self.accepted.len());
        for (name, mode) in modes {
            let write = match mode {
                ValueWrite::Automatic => CellWrite::automatic(),
                // Accepting a link is a manual choice already where a choice is possible.
                ValueWrite::Manual => match self.accepted.remove(&name) {
                    Some(link) => link.into(),
                    None => CellWrite::manual(self.plain.remove(&name)
                        .ok_or_else(|| format!("Missing override input '{name}'"))?),
                },
            };
            writes.insert(name, write);
        }
        writes.extend(self.plain.into_iter().map(|(name, value)| (name, value.into())));
        writes.extend(self.accepted.into_iter().map(|(name, link)| (name, link.into())));
        Ok(writes)
    }

    /// What a preview calculates with. A preview takes plain values, so an accepted link is
    /// named twice: where it points to, and the revision a save would accept.
    pub(super) fn into_preview(mut self) -> (HashMap<String, CellValue>, HashMap<String, AcceptLink>) {
        for (name, link) in &self.accepted {
            let value = CellValue { kind: Some(Kind::Link(LinkValue { id: link.id.get() })) };
            self.plain.insert(name.clone(), value);
        }
        let accepted = self.accepted.into_iter().map(|(name, link)| (name, link.into())).collect();
        (self.plain, accepted)
    }
}

fn take_link_selections(data: &mut serde_json::Value) -> Result<HashMap<String, ReviewedLink>, String> {
    let object = data.as_object_mut().ok_or("data must be object")?;
    let selected = object.iter().filter(|(_, value)| value.is_object())
        .map(|(name, value)| {
            let link = serde_json::from_value(value.clone())
                .map_err(|error| format!("Link '{name}' must name its record and the reviewed revision: {error}"))?;
            Ok((name.clone(), link))
        })
        .collect::<Result<HashMap<_, _>, String>>()?;
    object.retain(|name, _| !selected.contains_key(name));
    Ok(selected)
}

pub(super) async fn prepare_record(
    state: &AppState,
    client: &mut crate::grpc::GrpcClient,
    profile_name: String,
    table_name: String,
    mut data: serde_json::Value,
) -> Result<common::proto::kompress::tables_data::PostTableDataRequest, String> {
    let modes = take_value_writes(&mut data)?;
    let values = prepare_record_values(state, client, &profile_name, &table_name, data).await?;
    Ok(common::proto::kompress::tables_data::PostTableDataRequest {
        profile_name,
        table_name,
        data: values.into_writes(modes)?,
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

/// The row against the structure its table was opened with. When that does
/// not fit, the structure may have changed since, so it is asked for again once.
pub(super) async fn prepare_record_values(
    state: &AppState,
    client: &mut crate::grpc::GrpcClient,
    profile_name: &str,
    table_name: &str,
    data: serde_json::Value,
) -> Result<RecordValues, String> {
    let scope = state.session_scope(client)?;
    if let Some(schema) = state.table_structures.get(&scope, profile_name, table_name) {
        if let Ok(values) = record_values(table_name, data.clone(), &schema) {
            return Ok(values);
        }
        state.table_structures.evict(profile_name, table_name);
    }
    let schema = state.fetch_table_structure(client, profile_name, table_name).await?;
    record_values(table_name, data, &schema)
}

fn record_values(
    table_name: &str,
    mut data: serde_json::Value,
    schema: &TableStructureResponse,
) -> Result<RecordValues, String> {
    let accepted = take_link_selections(&mut data)?;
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
    let plain = kompress_app::value::convert_and_validate_data(&raw, schema)
        .map_err(crate::commands::command_error)?;
    for name in accepted.keys() {
        let column = schema.columns.iter().find(|column| &column.name == name)
            .ok_or_else(|| format!("Unknown column '{name}'"))?;
        let field_type = common::field_type::FieldType::parse(&column.field_type)
            .map_err(|error| error.to_string())?;
        if !matches!(field_type, common::field_type::FieldType::Link(_))
            || column.cell_kind != common::proto::kompress::common::CellKind::Link as i32 {
            return Err(format!("Column '{name}' is not a link"));
        }
    }
    Ok(RecordValues { plain, accepted })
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

pub(super) fn move_preview_json(
    preview: common::proto::kompress::tables_data::OwnerMovePreview,
) -> Result<serde_json::Value, String> {
    Ok(serde_json::json!({
        "preview_token": preview.preview_token,
        "refreshed_sources": preview.refreshed_sources.into_iter().map(|source| serde_json::json!({
            "column": source.column,
            "source_id": source.source_id.to_string(),
            "before_revision": source.before_revision.to_string(),
            "after_revision": source.after_revision.to_string(),
            "before_entry_id": source.before_entry_id.map(|id| id.to_string()),
            "after_entry_id": source.after_entry_id.map(|id| id.to_string()),
        })).collect::<Vec<_>>(),
        "underlying_copies": duplicate::value_changes(preview.underlying_copies)?,
        "changes": duplicate::value_changes(preview.changes)?,
        "records": ledger_correction::record_changes_json(preview.records)?,
        "owner": preview.owner.map(|owner| serde_json::json!({
            "table_name": owner.table_name,
            "old_id": owner.old_id.to_string(),
            "new_id": owner.new_id.to_string(),
        })),
        "hidden_records": preview.hidden_records,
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
    pricing_choices: Option<Vec<super::pricing::ChoiceInput>>,
    review_token: Option<String>,
) -> Result<serde_json::Value, String> {
    let expected_revision = parse_record_id(&expected_revision)?;
    let preview = review_token.as_deref() == Some("");
    let owner_move = review_token.map(|preview_token| common::proto::kompress::tables_data::OwnerMoveReview {
        expected_values: Default::default(),
        preview_token,
    });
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
                owner_move,
                row: Some(row),
                choices: super::pricing::choices(choices)?,
            },
        )
        .map_err(crate::commands::command_error)?;
        if preview {
            let response = pricing.preview_priced_owner_move(request).await
                .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?;
            return move_preview_json(response.into_inner());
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
        if owner_move.is_some() {
            let request = kompress_app::transport::authenticated_request(
                client.auth_token.as_deref(),
                common::proto::kompress::tables_data::PutTableDataConfirmedRequest {
                    update: Some(row),
                    owner_move,
                },
            )
            .map_err(crate::commands::command_error)?;
            if preview {
                let response = tables.preview_owner_move(request).await
                    .map_err(|status| refused_save_error(&state, &profile_name, &table_name, status))?;
                return move_preview_json(response.into_inner());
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

/// Keeps the protobuf variant through the webview boundary.
fn cell_json(cell: Option<&common::proto::kompress::common::CellValue>) -> serde_json::Value {
    cell.and_then(|cell| cell.kind.as_ref())
        .map_or(serde_json::Value::Null, |kind| serde_json::json!(crate::wire::Wire(kind)))
}

fn field_kind(raw: i32) -> Result<common::proto::kompress::tables_data::RecordFieldKind, String> {
    use common::proto::kompress::tables_data::RecordFieldKind;
    match RecordFieldKind::try_from(raw) {
        Ok(RecordFieldKind::Unspecified) | Err(_) => Err(format!("Invalid record field kind {raw}")),
        Ok(kind) => Ok(kind),
    }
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
    use super::{REVIEW_REQUIRED_REASON, ROW_STALE_REASON, record_command_error};
    use common::grpc_error::ERROR_REASON_METADATA_KEY;

    #[test]
    fn value_writes_preserve_typed_values_and_link_selections() {
        use common::proto::kompress::common::{AcceptLink, CellKind, CellWrite, cell_value::Kind, cell_write::Operation};
        use common::proto::kompress::table_structure::{TableColumn, TableStructureResponse};
        let schema = TableStructureResponse { columns: [
            ("quantity", "int", CellKind::Integer),
            ("discount", "int", CellKind::Integer),
            ("batch", "text", CellKind::Text),
            ("link", "link(products)", CellKind::Link),
            ("owner", "link(orders)", CellKind::Link),
            ("unit", "link(units)", CellKind::Link),
        ].into_iter().map(|(name, field_type, cell_kind)| TableColumn {
            name: name.into(), field_type: field_type.into(), cell_kind: cell_kind as i32, ..Default::default()
        }).collect() };
        let mut data = serde_json::json!({
            "quantity": "3",
            "discount": {"mode": "manual", "value": "15"},
            "batch": {"mode": "manual", "value": ""},
            "price": {"mode": "automatic"},
            "link": {"mode": "manual", "value": {"id": "9223372036854775807", "revision": "2"}},
            "owner": {"id": "9007199254740993", "revision": "9007199254740995"},
            "unit": "7",
        });
        let modes = super::take_value_writes(&mut data).unwrap();
        let values = super::record_values("lines", data, &schema).unwrap();
        let writes = values.into_writes(modes).unwrap();
        assert_eq!(writes["quantity"].plain_value().unwrap().kind, Some(Kind::Integer(3)));
        assert!(matches!(&writes["batch"].operation, Some(Operation::Manual(cell)) if matches!(cell.kind, Some(Kind::Empty(_)))));
        assert_eq!(writes["price"], CellWrite::automatic());
        assert!(matches!(&writes["discount"].operation, Some(Operation::Manual(cell)) if cell.kind == Some(Kind::Integer(15))));
        let accepted = |id, reviewed_revision| Some(Operation::AcceptLink(AcceptLink { id, reviewed_revision }));
        assert_eq!(writes["link"].operation, accepted(i64::MAX, 2));
        assert_eq!(writes["owner"].operation, accepted(9_007_199_254_740_993, 9_007_199_254_740_995));
        // A link that is only chosen points at its record and accepts nothing.
        assert!(matches!(&writes["unit"].plain_value().unwrap().kind, Some(Kind::Link(link)) if link.id == 7));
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
    fn link_selections_are_separate_from_scalar_record_fields() {
        let mut data = serde_json::json!({
          "primary.link": { "id": "9223372036854775807", "revision": "3" }, "note": "unchanged"
        });
        let selections = super::take_link_selections(&mut data).unwrap();
        assert_eq!(selections["primary.link"], common::domain::ReviewedLink::new(i64::MAX, 3).unwrap());
        assert_eq!(
            super::json_to_string_map(data).unwrap()["note"],
            "unchanged"
        );
        for selection in [
            serde_json::json!({"id": "42"}),
            serde_json::json!({"id": "42", "revision": "0"}),
            serde_json::json!({"id": "42", "revision": 2}),
            serde_json::json!({"id": "42", "revision": "2", "extra": true}),
        ] {
            assert!(
                super::take_link_selections(&mut serde_json::json!({"link": selection})).is_err()
            );
        }
    }

    #[test]
    fn a_preview_names_where_a_link_points_and_what_a_save_would_accept() {
        use common::proto::kompress::common::{CellKind, cell_value::Kind};
        use common::proto::kompress::table_structure::{TableColumn, TableStructureResponse};
        let schema = TableStructureResponse {
            columns: ["article", "unit"].into_iter().map(|name| TableColumn {
                name: name.into(), field_type: format!("link({name}s)"), cell_kind: CellKind::Link as i32, ..Default::default()
            }).collect(),
            ..Default::default()
        };
        let data = serde_json::json!({ "article": { "id": "42", "revision": "7" }, "unit": "3" });
        let (values, accepted) = super::record_values("lines", data, &schema).unwrap().into_preview();
        for (name, id) in [("article", 42), ("unit", 3)] {
            assert!(matches!(&values[name].kind, Some(Kind::Link(link)) if link.id == id), "{name}");
        }
        assert_eq!(accepted.len(), 1);
        assert_eq!((accepted["article"].id, accepted["article"].reviewed_revision), (42, 7));
    }

    #[test]
    fn linked_ids_and_revisions_cross_the_browser_boundary_as_strings() {
        let response = super::record_response_json(serde_json::json!({"row": {"resolved_links": {
          "link": {"id": i64::MAX, "saved": {"revision": 1}, "newer": {"revision": i64::MAX},
                   "baseline": {"revision": 2, "links": {"nested": {"revision": i64::MAX}}}}
        }}}))
        .unwrap();
        let link = &response["row"]["resolved_links"]["link"];
        assert_eq!(link["id"], i64::MAX.to_string());
        assert_eq!(link["saved"]["revision"], "1");
        assert_eq!(link["newer"]["revision"], i64::MAX.to_string());
        assert_eq!(link["baseline"]["revision"], "2");
        assert_eq!(link["baseline"]["links"]["nested"]["revision"], i64::MAX.to_string());
    }

    #[test]
    fn stale_errors_keep_the_status_code_the_server_sent() {
        for (kind, code) in [
            (ROW_STALE_REASON, tonic::Code::FailedPrecondition),
            (ROW_STALE_REASON, tonic::Code::Aborted),
            (REVIEW_REQUIRED_REASON, tonic::Code::FailedPrecondition),
            (REVIEW_REQUIRED_REASON, tonic::Code::Aborted),
        ] {
            let mut status = tonic::Status::new(code, "row changed");
            let metadata = status.metadata_mut();
            metadata.insert(ERROR_REASON_METADATA_KEY, tonic::metadata::MetadataValue::from_static(kind));
            metadata.insert("kompress-message-key", "record-changed-after-load".parse().unwrap());
            let encoded =
                record_command_error(anyhow::Error::new(status).context("PutTableData failed"));
            let value: serde_json::Value = serde_json::from_str(&encoded).expect("structured error");
            assert_eq!(value["kind"], kind);
            assert_eq!(value["reason"], kind);
            assert_eq!(value["code"], code as i32);
            assert_eq!(value["message"], "row changed");
            assert_eq!(value["i18n_key"], "record-changed-after-load");
        }
    }

    #[test]
    fn another_reason_stays_an_ordinary_error_that_names_it() {
        let mut status = tonic::Status::already_exists("taken");
        status.metadata_mut().insert(
            ERROR_REASON_METADATA_KEY,
            common::grpc_error::ROW_ID_CONFLICT_REASON.parse().unwrap(),
        );
        let value: serde_json::Value = serde_json::from_str(&record_command_error(status.into())).unwrap();
        assert_eq!(value["kind"], "grpc");
        assert_eq!(value["code"], tonic::Code::AlreadyExists as i32);
        assert_eq!(value["reason"], common::grpc_error::ROW_ID_CONFLICT_REASON);
    }
}
