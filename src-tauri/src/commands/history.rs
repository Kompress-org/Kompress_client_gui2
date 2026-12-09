use super::search::search_response_json;
use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn search_history(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    query: String,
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
        .search_versions(
            profile_name,
            Some(table_name),
            query,
            Some(50),
            Some(0),
            common::proto::kompress::search::SearchVersionScope::SavedVersions,
        )
        .await
        .map_err(crate::commands::command_error)?;
    search_response_json(resp)
}
