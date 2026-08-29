use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn render_template(state: State<'_, AppState>, path: String) -> Result<String, String> {
  std::fs::read_to_string(&path).map_err(|e| format!("Failed to read template '{}': {e}", path))
}
