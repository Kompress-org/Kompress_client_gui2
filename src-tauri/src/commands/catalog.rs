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
    table_structure_json(&resp).map_err(crate::commands::command_error)
}

/// The structure as the client gets it: with where each currency field goes, so
/// no page works that out on its own.
fn table_structure_json(
    structure: &common::proto::komp_ac::table_structure::TableStructureResponse,
) -> Result<serde_json::Value, serde_json::Error> {
    let groups = common::money_layout::money_groups(&structure.columns);
    let names: Vec<String> = structure.columns.iter().map(|column| column.name.clone()).collect();
    let layout = common::money_layout::lay_out_fields(&names, &groups);
    let mut value = serde_json::to_value(structure)?;
    value["money_groups"] = serde_json::to_value(&groups)?;
    value["field_layout"] = serde_json::to_value(&layout)?;
    Ok(value)
}

/// What a row's currency becomes once its link field holds `link_value`.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn follow_currency_source(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    currency_column: String,
    link_value: String,
    is_account_path: bool,
    stored_link: String,
    stored_currency: String,
    paired: String,
) -> Result<common::money_layout::FollowedCurrency, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    client
        .follow_currency_source(
            profile_name,
            table_name,
            currency_column,
            &link_value,
            is_account_path,
            &stored_link,
            &stored_currency,
            &paired,
        )
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_money_column_currency(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<(), String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let request = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    client
        .set_money_column_currency(request)
        .await
        .map_err(crate::commands::command_error)
}

#[cfg(test)]
mod money_layout_tests {
    use super::table_structure_json;
    use common::proto::komp_ac::{
        common::CurrencyFill,
        table_structure::{TableColumn, TableStructureResponse},
    };

    #[test]
    fn the_structure_says_where_each_currency_field_goes() {
        let column = |name: &str| TableColumn { name: name.into(), ..Default::default() };
        let structure = TableStructureResponse {
            columns: vec![
                TableColumn { currency_column: "Mena".into(), ..column("MD") },
                TableColumn { currency_column: "Mena".into(), ..column("D") },
                column("C.Uctu"),
                TableColumn {
                    currency_fill: CurrencyFill::LockedToSource as i32,
                    currency_source_link: "C.Uctu".into(),
                    ..column("Mena")
                },
                TableColumn { currency: "EUR".into(), ..column("Cena") },
            ],
            ..Default::default()
        };
        let value = table_structure_json(&structure).unwrap();
        assert_eq!(
            value["field_layout"],
            serde_json::json!([
                { "kind": "column", "value": "C.Uctu" },
                { "kind": "column", "value": "Mena" },
                { "kind": "column", "value": "MD" },
                { "kind": "column", "value": "D" },
                { "kind": "fixed_currency", "value": "EUR" },
                { "kind": "column", "value": "Cena" },
            ])
        );
        assert_eq!(
            value["money_groups"][0],
            serde_json::json!({
                "currency": { "kind": "column", "name": "Mena", "editable": false },
                "amounts": ["MD", "D"],
                "source_link": "C.Uctu",
            })
        );
    }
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
