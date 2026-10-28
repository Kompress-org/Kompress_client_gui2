use crate::state::AppState;
use common::proto::komp_ac::table_definition::ManagedTableKind;
use tauri::State;

pub(super) fn parse_managed_table_kind(value: i32) -> Result<ManagedTableKind, String> {
    match ManagedTableKind::try_from(value) {
        Ok(
            kind @ (ManagedTableKind::Dynamic
            | ManagedTableKind::SystemEditable
            | ManagedTableKind::SystemLocked),
        ) => Ok(kind),
        _ => Err(format!("Invalid managed table kind: {value}")),
    }
}

pub(super) fn catalog_profile_name(profile_name: Option<String>) -> Option<String> {
    profile_name.filter(|name| name != "global")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn global_catalog_omits_the_profile_name() {
        assert_eq!(catalog_profile_name(Some("global".into())), None);
        assert_eq!(catalog_profile_name(None), None);
        assert_eq!(
            catalog_profile_name(Some("billing".into())),
            Some("billing".into())
        );
    }
}

#[tauri::command]
pub async fn get_table_catalog(
    state: State<'_, AppState>,
    profile_name: Option<String>,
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
        .get_table_catalog(catalog_profile_name(profile_name))
        .await
        .map_err(crate::commands::command_error)?;
    for table in &resp.tables {
        parse_managed_table_kind(table.table_kind)?;
    }
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_table_structure(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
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
        .get_table_structure(profile_name, table_name)
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_profile_details(
    state: State<'_, AppState>,
    profile_name: String,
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
        .get_profile_details(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    for table in &resp.tables {
        parse_managed_table_kind(table.table_kind)?;
    }
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}
