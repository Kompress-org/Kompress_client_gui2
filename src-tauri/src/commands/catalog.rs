use crate::state::AppState;
use common::proto::kompress::table_definition::ManagedTableKind;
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
    use common::proto::kompress::table_definition::{
        ColumnDefinition, LinkedValueDefinition, TableDetail,
    };

    #[test]
    fn structure_preserves_link_modes_and_rejects_unknown_modes() {
        use common::proto::kompress::table_definition::LinkMode;
        use common::proto::kompress::table_structure::{TableColumn, TableStructureResponse};

        let mut structure = TableStructureResponse {
            columns: [LinkMode::Lookup, LinkMode::Copied].into_iter().map(|mode| TableColumn {
                name: format!("Customer{mode:?}"), field_type: "link(customers)".into(), link_mode: mode as i32,
                ..Default::default()
            }).collect(),
            ..Default::default()
        };
        let json = table_structure_json("orders", &structure).unwrap();
        assert_eq!(json["columns"][0]["link_mode"], LinkMode::Lookup as i32);
        assert_eq!(json["columns"][1]["link_mode"], LinkMode::Copied as i32);
        structure.columns[0].link_mode = 2;
        assert!(table_structure_json("orders", &structure).is_err());
    }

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
                        ..Default::default()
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
    fn link_targets_keep_their_case_and_account_numbers_are_no_links() {
        let kind = |field_type: &str, generated_from: &str, ledger_number: bool| {
            let mut value = serde_json::json!({});
            add_column_kind(&mut value, field_type, generated_from, ledger_number).unwrap();
            (value["link_target"].clone(), value["account_number"].clone())
        };

        assert_eq!(kind("link(Skladova_karta)", "", false), ("Skladova_karta".into(), false.into()));
        assert_eq!(kind("link(ledger_accounts)", "accounting", false), (serde_json::Value::Null, true.into()));
        assert_eq!(kind("account", "", false), (serde_json::Value::Null, true.into()));
        assert_eq!(kind("text", "", true), (serde_json::Value::Null, true.into()));
        assert_eq!(kind("", "", false), (serde_json::Value::Null, false.into()));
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
    // Always from the server: opening or refreshing a table renews what its saves use.
    let resp = state
        .fetch_table_structure(&mut client, &profile_name, &table_name)
        .await?;
    table_structure_json(&table_name, &resp)
}

/// The structure as the client gets it: with where each currency field goes, so
/// no page works that out on its own.
fn table_structure_json(
    table_name: &str,
    structure: &common::proto::kompress::table_structure::TableStructureResponse,
) -> Result<serde_json::Value, String> {
    let groups = common::money_layout::money_groups(&structure.columns);
    let names: Vec<String> = structure.columns.iter().map(|column| column.name.clone()).collect();
    let layout = common::money_layout::lay_out_fields(&names, &groups);
    let mut value = serde_json::to_value(structure).map_err(crate::commands::command_error)?;
    let ledger_accounts = common::alias::canonical_table_name(table_name) == "ledger_accounts";
    if let Some(columns) = value["columns"].as_array_mut() {
        for (value, column) in columns.iter_mut().zip(&structure.columns) {
            common::proto::kompress::table_definition::LinkMode::try_from(column.link_mode)
                .map_err(crate::commands::command_error)?;
            value["currency_choice"] = common::money_layout::is_editable_currency(column).into();
            add_column_kind(
                value,
                &column.field_type,
                &column.generated_from,
                ledger_accounts && column.name == "number",
            )?;
        }
    }
    value["money_groups"] = serde_json::to_value(&groups).map_err(crate::commands::command_error)?;
    value["field_layout"] = serde_json::to_value(&layout).map_err(crate::commands::command_error)?;
    Ok(value)
}

/// What a column's type means to the client, parsed here so no page reads type
/// names: `account_number` when its text is an account number, otherwise
/// `link_target`, the table a link points at, spelled as it was declared.
fn add_column_kind(
    value: &mut serde_json::Value,
    field_type: &str,
    generated_from: &str,
    ledger_account_number: bool,
) -> Result<(), String> {
    let field_type = (!field_type.is_empty())
        .then(|| common::field_type::FieldType::parse(field_type))
        .transpose()
        .map_err(crate::commands::command_error)?;
    let account_number = ledger_account_number
        || field_type.as_ref().is_some_and(|kind| {
            common::account_number::is_account_number_column(kind, generated_from)
        });
    value["account_number"] = account_number.into();
    value["link_target"] = field_type
        .as_ref()
        .and_then(common::field_type::FieldType::link_target)
        .filter(|_| !account_number)
        .into();
    Ok(())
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
    fill: common::proto::kompress::common::CurrencyFill,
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
    use common::proto::kompress::{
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
        let value = table_structure_json("orders", &structure).unwrap();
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
    add_column_kinds(&resp.tables, &mut details)?;
    Ok(details)
}

/// Gives every declared column its `account_number` and `link_target`.
fn add_column_kinds(
    tables: &[common::proto::kompress::table_definition::TableDetail],
    details: &mut serde_json::Value,
) -> Result<(), String> {
    let Some(table_values) = details["tables"].as_array_mut() else {
        return Ok(());
    };
    for (table, table_value) in tables.iter().zip(table_values) {
        let Some(column_values) = table_value["columns"].as_array_mut() else {
            continue;
        };
        let ledger_accounts = common::alias::canonical_table_name(&table.name) == "ledger_accounts";
        for (column, column_value) in table.columns.iter().zip(column_values) {
            let generated_from = table
                .column_behaviors
                .get(&column.name)
                .map_or("", |behavior| behavior.generated_from.as_str());
            add_column_kind(
                column_value,
                &column.field_type,
                generated_from,
                ledger_accounts && column.name == "number",
            )?;
        }
    }
    Ok(())
}

/// Names the table each linked value is copied from, as `source_table` beside
/// its `link_column` and `source_column`: the target of the link column the
/// value is copied through.
fn add_linked_value_sources(
    tables: &[common::proto::kompress::table_definition::TableDetail],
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

/// What each column of the table is, worked out by `kompress_app::field_info` so
/// the GUI never classifies a column on its own. Scripts and validations come
/// from `profile_name`; the structure and table definitions from
/// `metadata_profile_name` when given. A table whose scripts or validations
/// the user may not read is described without them.
#[tauri::command]
pub async fn get_table_column_info(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    metadata_profile_name: Option<String>,
) -> Result<Vec<kompress_app::field_info::ColumnInfo>, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let metadata_profile = metadata_profile_name.unwrap_or_else(|| profile_name.clone());
    let mut details_client = client.clone();
    let mut scripts_client = client.clone();
    let mut validation_client = client.clone();
    let (structure, details, scripts, validations) = tokio::join!(
        state.fetch_table_structure(&mut client, &metadata_profile, &table_name),
        details_client.get_profile_details(metadata_profile.clone()),
        scripts_client.get_table_scripts(profile_name.clone(), table_name.clone()),
        validation_client.get_table_validation(profile_name, table_name.clone()),
    );
    let structure = structure?;
    let details = details.map_err(crate::commands::command_error)?;
    let scripts = match scripts {
        Ok(response) => {
            kompress_app::scripts::scripts_from_response(response).map_err(crate::commands::command_error)?
        }
        Err(error) if is_permission_denied(&error) => Vec::new(),
        Err(error) => return Err(crate::commands::command_error(error)),
    };
    let validations = match validations {
        Ok(response) => response.fields,
        Err(error) if is_permission_denied(&error) => Vec::new(),
        Err(error) => return Err(crate::commands::command_error(error)),
    };
    kompress_app::field_info::build_table_column_info(
        &table_name,
        &structure,
        &details.tables,
        &scripts,
        &validations,
    )
    .map_err(crate::commands::command_error)
}

fn is_permission_denied(error: &anyhow::Error) -> bool {
    error.chain().any(|cause| {
        cause
            .downcast_ref::<tonic::Status>()
            .is_some_and(|status| status.code() == tonic::Code::PermissionDenied)
    })
}
