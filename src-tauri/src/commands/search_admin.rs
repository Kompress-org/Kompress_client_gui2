use crate::state::AppState;
use common::proto::kompress::search::{
    ReindexProfileRequest, ReindexResponse, ReindexTableChunkRequest, ReindexTableRequest,
    search_admin_client::SearchAdminClient,
};
use kompress_app::transport::authenticated_request;
use tauri::State;

fn response_json(response: ReindexResponse) -> serde_json::Value {
    serde_json::json!({
      "row_count": response.row_count,
      "affected_tables": response.affected_tables,
    })
}

#[tauri::command]
pub async fn reindex_table_chunk(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    row_ids: Vec<String>,
) -> Result<serde_json::Value, String> {
    let row_ids = row_ids
        .into_iter()
        .map(|row_id| {
            row_id
                .parse::<i64>()
                .map_err(|_| format!("Invalid row ID: {row_id}"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        let token = client.auth_token.clone().ok_or("not authenticated")?;
        (client.channel.clone(), token)
    };
    let response = SearchAdminClient::new(channel)
        .reindex_table_chunk(
            authenticated_request(
                Some(&token),
                ReindexTableChunkRequest {
                    profile_name,
                    table_name,
                    row_ids,
                },
            )
            .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(response_json(response))
}

#[tauri::command]
pub async fn reindex_table(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        let token = client.auth_token.clone().ok_or("not authenticated")?;
        (client.channel.clone(), token)
    };
    let response = SearchAdminClient::new(channel)
        .reindex_table(
            authenticated_request(
                Some(&token),
                ReindexTableRequest {
                    profile_name,
                    table_name,
                },
            )
            .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(response_json(response))
}

#[tauri::command]
pub async fn reindex_profile(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        let token = client.auth_token.clone().ok_or("not authenticated")?;
        (client.channel.clone(), token)
    };
    let response = SearchAdminClient::new(channel)
        .reindex_profile(
            authenticated_request(Some(&token), ReindexProfileRequest { profile_name })
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(response_json(response))
}
