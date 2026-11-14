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
    use common::proto::komp_ac::table_definition::{
        ColumnDefinition, LinkedValueDefinition, TableDetail,
    };

    #[test]
    fn linked_value_names_the_table_its_link_points_to() {
        let tables = vec![TableDetail {
            name: "Tovar".into(),
            columns: vec![
                ColumnDefinition {
                    name: "C.Zakazky".into(),
                    field_type: "link(Zakazka)".into(),
                    ..Default::default()
                },
                ColumnDefinition {
                    name: "Odberatel".into(),
                    field_type: "link(adresar)".into(),
                    linked_value: Some(LinkedValueDefinition {
                        link_column: "C.Zakazky".into(),
                        source_column: "Odberatel".into(),
                    }),
                    ..Default::default()
                },
            ],
            ..Default::default()
        }];
        let mut details = serde_json::json!({
            "tables": [{ "columns": [{ "linked_value": null }, { "linked_value": {} }] }]
        });

        add_linked_value_sources(&tables, &mut details).unwrap();

        assert_eq!(details["tables"][0]["columns"][0]["linked_value"], serde_json::Value::Null);
        assert_eq!(
            details["tables"][0]["columns"][1]["linked_value"]["source_table"],
            "Zakazka"
        );
    }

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
    if let Some(columns) = value["columns"].as_array_mut() {
        for (value, column) in columns.iter_mut().zip(&structure.columns) {
            value["currency_choice"] = common::money_layout::is_editable_currency(column).into();
        }
    }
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
    is_account_number: bool,
    stored_link: String,
    stored_currency: String,
    paired: String,
    fill: common::proto::komp_ac::common::CurrencyFill,
    current_currency: String,
    amounts_held: bool,
) -> Result<common::money_layout::FollowedCurrency, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let link_value = if is_account_number && !link_value.is_empty() {
        super::accounting::normalize_account_number(link_value)?
    } else { link_value };
    client
        .follow_currency_source(
            profile_name,
            table_name,
            currency_column,
            &link_value,
            is_account_number,
            &stored_link,
            &stored_currency,
            &paired,
            fill,
            &current_currency,
            amounts_held,
        )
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
                TableColumn { currency_column: "Mena".into(), currency_fill: CurrencyFill::LockedToSource as i32, currency_source_link: "C.Uctu".into(), ..column("MD") },
                TableColumn { currency_column: "Mena".into(), currency_fill: CurrencyFill::LockedToSource as i32, currency_source_link: "C.Uctu".into(), ..column("D") },
                column("C.Uctu"),
                TableColumn { currency: "EUR".into(), ..column("Cena") },
            ],
            ..Default::default()
        };
        let value = table_structure_json(&structure).unwrap();
        assert_eq!(
            value["field_layout"],
            serde_json::json!([
                { "kind": "column", "value": "C.Uctu" },
                { "kind": "source_currency", "value": "Mena" },
                { "kind": "column", "value": "MD" },
                { "kind": "column", "value": "D" },
                { "kind": "fixed_currency", "value": "EUR" },
                { "kind": "column", "value": "Cena" },
            ])
        );
        assert_eq!(
            value["money_groups"][0],
            serde_json::json!({
                "currency": { "kind": "source", "name": "Mena" },
                "amounts": ["MD", "D"],
                "source_link": "C.Uctu",
                "fill": "LockedToSource",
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
    let mut details = serde_json::to_value(&resp).map_err(crate::commands::command_error)?;
    add_linked_value_sources(&resp.tables, &mut details)?;
    Ok(details)
}

/// Names the table each linked value is copied from, as `source_table` beside
/// its `link_column` and `source_column`: the target of the link column the
/// value is copied through.
fn add_linked_value_sources(
    tables: &[common::proto::komp_ac::table_definition::TableDetail],
    details: &mut serde_json::Value,
) -> Result<(), String> {
    let Some(table_values) = details["tables"].as_array_mut() else {
        return Ok(());
    };
    for (table, table_value) in tables.iter().zip(table_values) {
        let Some(column_values) = table_value["columns"].as_array_mut() else {
            continue;
        };
        for (column, column_value) in table.columns.iter().zip(column_values) {
            let Some(linked) = &column.linked_value else {
                continue;
            };
            let Some(link) = table
                .columns
                .iter()
                .find(|candidate| candidate.name == linked.link_column)
            else {
                continue;
            };
            let field_type = common::field_type::FieldType::parse(&link.field_type)
                .map_err(crate::commands::command_error)?;
            if let Some(target) = field_type.link_target() {
                column_value["linked_value"]["source_table"] = target.into();
            }
        }
    }
    Ok(())
}
