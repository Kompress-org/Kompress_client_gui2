use crate::state::AppState;
use crate::wire::Wire;
use common::money::MoneyRounding;
use tauri::State;

#[tauri::command]
pub async fn get_catalog(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<Wire<common::proto::kompress::analytics::GetAnalyticsCatalogResponse>, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_analytics_catalog(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    for table in &resp.tables {
        for column in &table.columns {
            MoneyRounding::try_from(column.rounding).map_err(crate::commands::command_error)?;
        }
    }
    Ok(Wire(resp))
}

#[tauri::command]
pub async fn execute_query(
    state: State<'_, AppState>,
    profile_name: String,
    sql: String,
    max_rows: u32,
) -> Result<kompress_app::analytics::QueryResult, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let stream = client
        .execute_analytics_query(profile_name, sql, max_rows)
        .await
        .map_err(crate::commands::command_error)?;
    kompress_app::analytics::collect_result(stream)
        .await
        .map_err(crate::commands::command_error)
}
