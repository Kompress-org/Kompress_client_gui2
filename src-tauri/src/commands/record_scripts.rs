use std::collections::HashMap;

use kompress_app::scripts::evaluate_script_preview_with_overrides;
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
    kompress_app::scripts::load_script_preview(&mut client, profile_name, table_name, row_id, row_data)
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
        evaluate_script_preview_with_overrides(snapshot, row_data, &overridden.into_iter().collect())
    })
    .await
    .map_err(command_error)?
    .map_err(command_error)
}
