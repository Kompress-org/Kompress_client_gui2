use std::collections::HashMap;

use common::domain::ReviewedLink;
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
    accepted_links: HashMap<String, ReviewedLink>,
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
    kompress_app::scripts::load_script_preview(&mut client, profile_name, table_name, row_id, row_data, accepted_links)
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// The argument as the page sends it. `load_script_preview` takes it as it is.
    fn accepted(links: serde_json::Value) -> Result<HashMap<String, ReviewedLink>, serde_json::Error> {
        serde_json::from_value(links)
    }

    #[test]
    fn accepted_links_reach_the_preview_with_the_exact_record_and_revision() {
        let links = accepted(json!({ "Customer": { "id": "9223372036854775807", "revision": "9007199254740993" } })).unwrap();
        assert_eq!(links["Customer"], ReviewedLink::new(i64::MAX, 9_007_199_254_740_993).unwrap());
        assert!(accepted(json!({})).unwrap().is_empty());
    }

    #[test]
    fn a_link_without_a_reviewed_revision_is_no_acceptance() {
        for link in [
            json!("42"),
            json!({ "id": "42" }),
            json!({ "id": "42", "revision": null }),
            json!({ "id": "42", "revision": "0" }),
            json!({ "id": 42, "revision": 7 }),
        ] {
            assert!(accepted(json!({ "Customer": link })).is_err());
        }
    }
}
