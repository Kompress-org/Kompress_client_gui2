use crate::state::AppState;
use crate::wire::Wire;
use tauri::State;

#[tauri::command]
pub async fn create_profile(
    state: State<'_, AppState>,
    profile_name: String,
    accounting_currency: Option<String>,
) -> Result<Wire<common::proto::kompress::table_definition::CreateProfileResponse>, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    client
        .create_profile(
            common::proto::kompress::table_definition::CreateProfileRequest {
                profile_name,
                accounting_currency,
            },
        )
        .await
        .map(crate::wire::Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_profiles(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_profile_tree()
        .await
        .map_err(crate::commands::command_error)?;
    // profile tree is hierarchical; flatten to names for the Home profile picker
    let names: Vec<String> = resp.profiles.into_iter().map(|p| p.name).collect();
    Ok(names)
}

#[tauri::command]
pub async fn get_profile_tree(state: State<'_, AppState>) -> Result<Wire<common::proto::kompress::table_definition::ProfileTreeResponse>, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_profile_tree()
        .await
        .map_err(crate::commands::command_error)?;
    for profile in &resp.profiles {
        for table in &profile.tables {
            super::catalog::parse_managed_table_kind(table.table_kind)?;
        }
    }
    Ok(Wire(resp))
}
