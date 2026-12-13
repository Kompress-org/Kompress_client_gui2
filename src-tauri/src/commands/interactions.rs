//! Interactive dialogs and triggers: reading and storing a table's rules,
//! stepping a save or delete through them, and the editor's helpers.

use std::collections::HashMap;

use common::interaction::{ConditionGroup, InteractionTriggerEvent, TableInteractionRule};
use common::interaction_eval::{
    InteractionEvalRequest, InteractionStepOutcome, PendingDialogChoice,
};
use kompress_app::interactions::InteractionColumn;
use serde::Serialize;
use tauri::State;

use crate::commands::command_error;
use crate::grpc::GrpcClient;
use crate::state::{AppState, lock_state};

/// Row versions travel as text so JavaScript numbers never round them.
#[derive(Serialize)]
pub struct TableInteractionsPayload {
    rules: Vec<TableInteractionRule>,
    row_version: String,
}

#[derive(Serialize)]
pub struct SetTableInteractionsPayload {
    row_version: String,
}

fn client(state: &AppState) -> Result<GrpcClient, String> {
    lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".into())
}

fn parse_row_version(text: &str) -> Result<i64, String> {
    text.trim()
        .parse::<i64>()
        .map_err(|_| format!("row version {text} is not a whole number"))
}

#[tauri::command]
pub async fn get_table_interactions(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<TableInteractionsPayload, String> {
    let (rules, row_version) = client(&state)?
        .get_table_interactions(profile_name, table_name)
        .await
        .map_err(command_error)?;
    Ok(TableInteractionsPayload {
        rules,
        row_version: row_version.to_string(),
    })
}

#[tauri::command]
pub async fn set_table_interactions(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    rules: Vec<TableInteractionRule>,
    expected_row_version: String,
) -> Result<SetTableInteractionsPayload, String> {
    let expected_row_version = parse_row_version(&expected_row_version)?;
    let row_version = client(&state)?
        .set_table_interactions(profile_name, table_name, &rules, expected_row_version)
        .await
        .map_err(command_error)?;
    Ok(SetTableInteractionsPayload {
        row_version: row_version.to_string(),
    })
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn step_table_interactions(
    rules: Vec<TableInteractionRule>,
    table_name: String,
    event: InteractionTriggerEvent,
    is_new_row: bool,
    columns: Vec<InteractionColumn>,
    values: HashMap<String, String>,
    original_values: HashMap<String, String>,
    completed_rules: Vec<String>,
    choices: HashMap<String, String>,
    pending_choice: Option<PendingDialogChoice>,
) -> Result<InteractionStepOutcome, String> {
    tokio::task::spawn_blocking(move || {
        let request = InteractionEvalRequest {
            table_name,
            event,
            is_new_row,
            columns: kompress_app::interactions::column_metas(&columns)?,
            values,
            original_values,
            completed_rules,
            choices,
            pending_choice,
        };
        kompress_app::interactions::step_table_interactions(&rules, &request)
    })
    .await
    .map_err(command_error)?
    .map_err(command_error)
}

#[tauri::command]
pub async fn convert_interaction_condition_to_steel(
    table_name: String,
    condition: ConditionGroup,
    columns: Vec<InteractionColumn>,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        kompress_app::interactions::convert_condition_to_steel(&table_name, &condition, &columns)
    })
    .await
    .map_err(command_error)?
    .map_err(command_error)
}

#[tauri::command]
pub async fn validate_table_interaction_rules(
    table_name: String,
    rules: Vec<TableInteractionRule>,
    columns: Vec<InteractionColumn>,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        kompress_app::interactions::validate_table_interaction_rules(&table_name, &rules, &columns)
    })
    .await
    .map_err(command_error)?
    .map_err(command_error)
}
