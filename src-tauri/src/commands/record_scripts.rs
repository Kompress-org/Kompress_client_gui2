use std::collections::{HashMap, HashSet};

use common::proto::komp_ac::table_script::{GetTableScriptsResponse, ScriptEnforcement};

use komp_app::scripts::ScriptPreviewSnapshot;
use tauri::State;

use crate::commands::command_error;
use crate::state::AppState;

#[tauri::command]
pub async fn prepare_record_script_preview(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    row_id: Option<String>,
    row_data: HashMap<String, String>,
) -> Result<String, String> {
    let row_id = row_id
        .map(|id| {
            id.parse::<i64>()
                .ok()
                .filter(|id| *id > 0)
                .ok_or_else(|| "Record ID must be a positive integer".to_string())
        })
        .transpose()?;
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or("not connected")?;
    // Keep i64 identifiers inside the encoded snapshot out of JavaScript's number type.
    komp_app::scripts::load_script_preview(&mut client, profile_name, table_name, row_id, row_data)
        .await
        .and_then(|snapshot| serde_json::to_string(&snapshot).map_err(Into::into))
        .map_err(command_error)
}

#[tauri::command]
pub async fn calculate_record_script_preview(
    snapshot: String,
    row_data: HashMap<String, String>,
    overridden: Vec<String>,
) -> Result<HashMap<String, String>, String> {
    tokio::task::spawn_blocking(move || {
        let snapshot = serde_json::from_str(&snapshot)?;
        let overridden = overridden.into_iter().collect();
        let mut values = evaluate_with_overrides(&snapshot, &row_data, &overridden)?;
        // Compare each pinned value with its calculation while preserving the other pins.
        for column in &overridden {
            let mut other_overrides = overridden.clone();
            other_overrides.remove(column);
            if let Some(expected) = evaluate_with_overrides(&snapshot, &row_data, &other_overrides)?.remove(column) {
                values.insert(column.clone(), expected);
            }
        }
        Ok::<_, anyhow::Error>(values)
    })
    .await
    .map_err(command_error)?
    .map_err(command_error)
}

pub(super) fn evaluate_with_overrides(
    snapshot: &serde_json::Value,
    row_data: &HashMap<String, String>,
    overridden: &HashSet<String>,
) -> anyhow::Result<HashMap<String, String>> {
    let mut snapshot = snapshot.clone();
    if !overridden.is_empty() {
        let mut scripts: GetTableScriptsResponse = serde_json::from_value(snapshot["scripts"].take())?;
        scripts.scripts.retain(|script| {
            script.enforcement != ScriptEnforcement::Overridable as i32 || !overridden.contains(&script.target_column)
        });
        snapshot["scripts"] = serde_json::to_value(scripts)?;
    }
    let snapshot: ScriptPreviewSnapshot = serde_json::from_value(snapshot)?;
    komp_app::scripts::evaluate_script_preview(snapshot, row_data.clone())
}
