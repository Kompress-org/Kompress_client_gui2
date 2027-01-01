//! Reads profile blueprint files and turns their tables into builder drafts.
//! The server checks a blueprint again when it plans or imports it.

use std::collections::BTreeMap;
use std::path::Path;

use common::blueprint::{Blueprint, ParseError};
use common::field_type::FieldType;
use common::money::MoneyRounding;
use common::proto::kompress::table_definition::{
    AccountingDefinition, ColumnTypeSpelling, ExchangeRateDefinition, LedgerPostingDefinition,
    LinkMode, RowCurrencyDefinition,
};
use common::proto::kompress::table_definition::list_column_types_response::ColumnType;
use serde::Serialize;
use tauri::State;

use crate::state::AppState;

pub mod connections;

fn translated(key: &str, args: serde_json::Value) -> String {
    serde_json::json!({ "i18n_key": key, "args": args }).to_string()
}

fn parse_error(error: ParseError) -> String {
    match error {
        ParseError::TooLarge => translated("blueprint-too-large", serde_json::json!({})),
        ParseError::Unsupported { format, version } if format == common::blueprint::FORMAT => {
            translated(
                "blueprint-unsupported-version",
                serde_json::json!({ "version": version, "supported": common::blueprint::VERSION }),
            )
        }
        ParseError::Unsupported { .. } | ParseError::Invalid(_) => {
            translated("blueprint-invalid-draft", serde_json::json!({}))
        }
    }
}

const PROFILE_SUFFIX: &str = ".kompress-profile.json";
const CONNECTIONS_SUFFIX: &str = ".kompress-connections.json";

/// A profile blueprint, and the connections file merged into it, if any.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedBlueprint {
    blueprint: Blueprint,
    connections_path: Option<String>,
}

/// Reads the profile at `path` with the connections at `connections_path`.
/// Without one, the matching connections file next to the profile is used.
#[tauri::command]
pub fn read_blueprint(path: String, connections_path: Option<String>) -> Result<LoadedBlueprint, String> {
    let json = std::fs::read_to_string(&path).map_err(crate::commands::command_error)?;
    if let Some(connections_path) = connections_path {
        let connections = std::fs::read_to_string(&connections_path).map_err(crate::commands::command_error)?;
        return with_connections(&json, &connections, connections_path);
    }
    let blueprint = common::blueprint::parse(&json).map_err(parse_error)?;
    let takes_connections = blueprint.modules.iter().any(|module| module == "connect_tables")
        && !blueprint.profile.settings.contains_key("table_connections");
    if let Some(sibling) = sibling_connections_path(&path).filter(|_| takes_connections) {
        match std::fs::read_to_string(&sibling) {
            Ok(connections) => return with_connections(&json, &connections, sibling),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(crate::commands::command_error(error)),
        }
    }
    Ok(LoadedBlueprint { blueprint, connections_path: None })
}

fn with_connections(json: &str, connections: &str, connections_path: String) -> Result<LoadedBlueprint, String> {
    let blueprint = common::blueprint::parse_with_connections(json, connections).map_err(|error| match error {
        ParseError::Invalid(_) => translated("blueprint-invalid-pair", serde_json::json!({})),
        _ => parse_error(error),
    })?;
    Ok(LoadedBlueprint { blueprint, connections_path: Some(connections_path) })
}

/// `dir/<stem>.kompress-connections.json` for `dir/<stem>.kompress-profile.json`.
fn sibling_connections_path(path: &str) -> Option<String> {
    let path = Path::new(path);
    let stem = path.file_name()?.to_str()?.strip_suffix(PROFILE_SUFFIX)?;
    if stem.is_empty() {
        return None;
    }
    let sibling = path.with_file_name(format!("{stem}{CONNECTIONS_SUFFIX}"));
    Some(sibling.to_str()?.to_owned())
}

/// Reads the profile file alone. A single table needs no connections.
fn read_profile(path: &str) -> Result<Blueprint, String> {
    let json = std::fs::read_to_string(path).map_err(crate::commands::command_error)?;
    common::blueprint::parse(&json).map_err(parse_error)
}

/// A blueprint table as the create-table form fills it in.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableCreationDraft {
    table_name: String,
    global: bool,
    columns: Vec<DraftColumn>,
    generated_aliases: BTreeMap<String, String>,
    generated_indexes: Vec<String>,
    unique_groups: Vec<common::proto::kompress::table_definition::UniqueGroup>,
    row_display_columns: Vec<String>,
    owner_link_column: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
struct DraftColumn {
    name: String,
    /// Empty for a linked value, which has no type of its own.
    field_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    link_mode: Option<i32>,
    link_conditions: Vec<common::proto::kompress::table_definition::LinkCondition>,
    linked_value: Option<DraftLinkedValue>,
    indexed: bool,
    quantity_ledger: bool,
    allow_negative_balance: bool,
    required: bool,
    unique: bool,
    rounded: bool,
    currency: String,
    compound: bool,
    boolean_ledger: i32,
    row_currency: Option<RowCurrencyDefinition>,
    exchange_rate: Option<ExchangeRateDefinition>,
    ledger_postings: Vec<LedgerPostingDefinition>,
    accounting: Option<AccountingDefinition>,
}

#[derive(Debug, PartialEq, Serialize)]
struct DraftLinkedValue {
    link_column: String,
    source_column: String,
    mode: i32,
    overridable: bool,
}

/// Why a table cannot be loaded into the form, naming what does not fit.
#[derive(Debug, PartialEq)]
struct Unsupported(String);

fn unsupported<T>(detail: impl Into<String>) -> Result<T, Unsupported> {
    Err(Unsupported(detail.into()))
}

/// Builds the create-table draft for the table at `table_index` of the
/// blueprint file at `path`.
#[tauri::command]
pub async fn blueprint_table_draft(
    state: State<'_, AppState>,
    path: String,
    table_index: usize,
) -> Result<TableCreationDraft, String> {
    let blueprint = read_profile(&path)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let types = client
        .list_column_types()
        .await
        .map_err(crate::commands::command_error)?
        .column_types;
    table_draft(&blueprint, table_index, &types).map_err(|Unsupported(detail)| {
        translated(
            "blueprint-draft-unsupported",
            serde_json::json!({ "detail": detail }),
        )
    })
}

fn table_draft(
    blueprint: &Blueprint,
    table_index: usize,
    types: &[ColumnType],
) -> Result<TableCreationDraft, Unsupported> {
    let Some(table) = blueprint.tables.get(table_index) else {
        return unsupported("table");
    };
    let columns = table
        .columns
        .iter()
        .map(|column| {
            let meta = column
                .field_type
                .as_ref()
                .and_then(|field_type| column_type(types, field_type));
            if column.linked_value.is_none() && !meta.is_some_and(|meta| meta.declarable) {
                return unsupported(format!(
                    "{}: {}",
                    column.name,
                    column.field_type.as_ref().map(ToString::to_string).unwrap_or_default(),
                ));
            }
            let definition = column.to_definition();
            Ok(DraftColumn {
                name: column.name.clone(),
                field_type: definition.field_type,
                link_conditions: definition.link_conditions,
                link_mode: column
                    .field_type
                    .as_ref()
                    .filter(|field_type| matches!(field_type, FieldType::Link(_)))
                    .map(|_| column.link_mode as i32),
                linked_value: column.linked_value.as_ref().map(|linked| DraftLinkedValue {
                    link_column: linked.link_column.clone(),
                    source_column: linked.source_column.clone(),
                    mode: linked.mode as i32,
                    overridable: linked.overridable,
                }),
                indexed: table.indexes.contains(&column.name),
                quantity_ledger: column.quantity_ledger,
                allow_negative_balance: column.quantity_ledger && !table.lifecycle_policy
                    .nonnegative_ledger_columns.iter().any(|name| {
                        common::alias::canonical_alias(name) == common::alias::canonical_alias(&column.name)
                    }),
                required: column.required,
                unique: column.unique,
                rounded: column.rounding != MoneyRounding::None,
                currency: column.currency.clone().unwrap_or_default(),
                compound: meta.is_some_and(|meta| meta.compound),
                boolean_ledger: definition.boolean_ledger,
                row_currency: definition.row_currency,
                exchange_rate: definition.exchange_rate,
                ledger_postings: definition.ledger_postings,
                accounting: definition.accounting,
            })
        })
        .collect::<Result<Vec<_>, Unsupported>>()?;
    Ok(TableCreationDraft {
        table_name: table.name.clone(),
        global: table.global,
        columns,
        generated_aliases: table.generated_aliases.clone(),
        unique_groups: table.unique_groups.clone(),
        generated_indexes: table
            .indexes
            .iter()
            .filter(|name| !table.columns.iter().any(|column| &column.name == *name))
            .cloned()
            .collect(),
        row_display_columns: table.row_display_columns.clone(),
        owner_link_column: table.lifecycle_policy.owner_link_column.clone(),
    })
}

/// The server's description of `field_type`. A bare type is matched by its
/// name; a link or an enum ledger by the spelling taking its arguments.
fn column_type<'a>(types: &'a [ColumnType], field_type: &FieldType) -> Option<&'a ColumnType> {
    types.iter().find(|kind| match kind.spelling() {
        ColumnTypeSpelling::Bare => FieldType::parse(&kind.name)
            .is_ok_and(|declared| declared.same_type(field_type)),
        ColumnTypeSpelling::Link => matches!(field_type, FieldType::Link(_)),
        ColumnTypeSpelling::Options => matches!(field_type, FieldType::EnumLedger(_)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn blueprint(table: Value) -> Blueprint {
        common::blueprint::parse(&json!({
            "format": common::blueprint::FORMAT, "version": 5,
            "source_profile": "dev", "profile": { "description": null, "is_active": true },
            "tables": [table], "reports": [], "modules": [], "module_tables": [],
        }).to_string()).unwrap()
    }

    fn types() -> Vec<ColumnType> {
        vec![
            ColumnType { name: "money".into(), declarable: true, ..Default::default() },
            ColumnType { name: "boolean".into(), declarable: true, ..Default::default() },
            ColumnType { name: "date".into(), declarable: true, ..Default::default() },
            ColumnType { name: "exchange_rate".into(), declarable: true, compound: true, ..Default::default() },
            ColumnType { name: "accounting".into(), declarable: true, compound: true, ..Default::default() },
            ColumnType { name: "link".into(), declarable: true,
                spelling: ColumnTypeSpelling::Link.into(), ..Default::default() },
        ]
    }

    #[test]
    fn imported_ledger_rules_use_aliases_and_preserve_unrestricted_columns() {
        let source = blueprint(json!({
            "name": "accounts",
            "lifecycle_policy": { "nonnegative_ledger_columns": ["cash"] },
            "columns": [
                { "name": "Cash", "field_type": "money", "currency": "EUR", "quantity_ledger": true },
                { "name": "Credit", "field_type": "money", "currency": "EUR", "quantity_ledger": true }
            ]
        }));
        let draft = table_draft(&source, 0, &types()).unwrap();
        assert!(!draft.columns[0].allow_negative_balance);
        assert!(draft.columns[1].allow_negative_balance);
    }

    #[test]
    fn declarations_fill_the_form_without_reconstructing_storage() {
        let source = blueprint(json!({
            "name": "journal", "global": true,
            "lifecycle_policy": {
                "owner_link_column": "Customer", "parent_freeze_link_column": "Customer",
                "freeze_mode": "manual", "unfreeze_policy": "allowed", "retirement": "enabled"
            },
            "columns": [
                { "name": "Total", "field_type": "money", "required": true, "unique": true,
                  "rounding": "half_up", "currency": "EUR", "quantity_ledger": true },
                { "name": "Customer", "field_type": "link(customers)", "link_mode": "Copied" },
                { "name": "City", "linked_value": { "link_column": "Customer", "source_column": "City", "mode": "Copied" } },
                { "name": "Posting", "field_type": "accounting" },
            ],
            "generated_aliases": { "debit": "Debit EUR" },
            "indexes": ["Total", "Customer", "Debit EUR"], "row_display_columns": ["City", "Debit EUR"],
            "hidden_from_forms": ["City"], "validations": [{ "column": "Total", "changes": { "required": false } }],
        }));
        let draft = table_draft(&source, 0, &types()).unwrap();
        assert_eq!(draft.table_name, "journal");
        assert_eq!(draft.owner_link_column.as_deref(), Some("Customer"));
        assert!(draft.global);
        let total = &draft.columns[0];
        assert_eq!(total.field_type, "money");
        assert!(total.allow_negative_balance);
        assert!(total.required && total.unique && total.rounded && total.quantity_ledger && total.indexed);
        assert_eq!(total.currency, "EUR");
        assert_eq!(draft.columns[1].link_mode, Some(1));
        assert!(draft.columns[1].indexed);
        assert_eq!(draft.columns[2].field_type, "");
        assert_eq!(draft.columns[2].linked_value, Some(DraftLinkedValue {
            link_column: "Customer".into(), source_column: "City".into(), mode: 1, overridable: false,
        }));
        assert!(draft.columns[3].compound);
        assert_eq!(draft.generated_aliases, BTreeMap::from([("debit".into(), "Debit EUR".into())]));
        assert_eq!(draft.generated_indexes, ["Debit EUR"]);
        assert_eq!(draft.row_display_columns, ["City", "Debit EUR"]);
    }

    #[test]
    fn advanced_creation_settings_use_the_common_request_contract() {
        let source = blueprint(json!({ "name": "orders", "columns": [
            { "name": "Amount", "field_type": "money", "row_currency": {
                "column": "Currency", "fill": { "kind": "default_from_source", "source": {
                    "link_column": "Customer", "source_column": "Currency" } } },
              "ledger_postings": [{ "link_column": "Customer", "target_column": "Balance", "date_column": "Date" }] },
            { "name": "Paid", "field_type": "boolean", "boolean_ledger": "all" },
            { "name": "exchange_rate", "field_type": "exchange_rate", "exchange_rate": {
                "currency_column": "Currency", "basis_date_column": "Date" } },
            { "name": "accounting", "field_type": "accounting", "accounting": { "accounting_amount_column": "Total" } },
            { "name": "Date", "field_type": "date", "required": true },
            { "name": "Total", "field_type": "money", "currency": "EUR" },
            { "name": "Customer", "field_type": "link(customers)" },
        ] }));
        let draft = table_draft(&source, 0, &types()).unwrap();
        let definition = source.tables[0].columns[0].to_definition();
        assert_eq!(draft.columns[0].row_currency, definition.row_currency);
        assert_eq!(draft.columns[0].ledger_postings, definition.ledger_postings);
        assert_eq!(draft.columns[1].boolean_ledger, 2);
        assert_eq!(draft.columns[2].exchange_rate, Some(ExchangeRateDefinition {
            currency_column: "Currency".into(), basis_date_column: "Date".into(),
        }));
        assert_eq!(draft.columns[3].accounting.as_ref().unwrap().accounting_amount_column, "Total");
    }

    #[test]
    fn unavailable_form_types_are_named_and_missing_tables_are_refused() {
        let source = blueprint(json!({ "name": "notes", "columns": [{ "name": "Note", "field_type": "text" }] }));
        assert_eq!(table_draft(&source, 0, &types()), Err(Unsupported("Note: text".into())));
        assert_eq!(table_draft(&source, 1, &types()), Err(Unsupported("table".into())));
    }

    /// A folder of blueprint files, removed when the test ends.
    pub(super) struct Folder(std::path::PathBuf);

    impl Folder {
        pub(super) fn new() -> Self {
            let path = std::env::temp_dir().join(format!("kompress-blueprint-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir(&path).unwrap();
            Self(path)
        }

        /// Writes `contents` to `name`, creating its folder, and returns the path.
        pub(super) fn write(&self, name: &str, contents: &str) -> String {
            let path = self.0.join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, contents).unwrap();
            path.to_str().unwrap().to_owned()
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn profile_json(modules: Value, connections: Option<Value>) -> String {
        let mut profile = json!({ "description": null, "is_active": true });
        if let Some(connections) = connections {
            profile["table_connections"] = connections;
        }
        json!({
            "format": common::blueprint::FORMAT, "version": common::blueprint::VERSION,
            "source_profile": "dev", "profile": profile,
            "tables": [], "reports": [], "modules": modules, "module_tables": [],
        }).to_string()
    }

    fn connections_json(name: &str) -> String {
        json!({
            "format": "kompress-table-connections", "version": 1, "table_connections": [{ "name": name }],
        }).to_string()
    }

    fn connections(loaded: &LoadedBlueprint) -> Option<&Value> {
        loaded.blueprint.profile.settings.get("table_connections")
    }

    #[test]
    fn matching_sibling_connections_are_loaded() {
        let folder = Folder::new();
        let profile = folder.write("sales.kompress-profile.json", &profile_json(json!(["connect_tables"]), None));
        let sibling = folder.write("sales.kompress-connections.json", &connections_json("Invoice"));
        folder.write("other.kompress-connections.json", &connections_json("Other"));
        let loaded = read_blueprint(profile, None).unwrap();
        assert_eq!(connections(&loaded), Some(&json!([{ "name": "Invoice" }])));
        assert_eq!(loaded.connections_path.as_deref(), Some(sibling.as_str()));
        let sent = serde_json::to_value(&loaded).unwrap();
        assert_eq!(sent["connectionsPath"], json!(sibling));
        assert_eq!(sent["blueprint"]["profile"]["table_connections"], json!([{ "name": "Invoice" }]));
    }

    #[test]
    fn missing_sibling_connections_leave_the_profile_as_it_is() {
        let folder = Folder::new();
        let profile = folder.write("sales.kompress-profile.json", &profile_json(json!(["connect_tables"]), None));
        let loaded = read_blueprint(profile, None).unwrap();
        assert_eq!(connections(&loaded), None);
        assert_eq!(loaded.connections_path, None);
    }

    #[test]
    fn sibling_connections_are_ignored_where_they_do_not_apply() {
        let folder = Folder::new();
        let embedded = json!([{ "name": "Embedded" }]);
        let enabled = profile_json(json!(["connect_tables"]), None);
        for (name, profile, sibling, expected) in [
            ("embedded.kompress-profile.json", profile_json(json!(["connect_tables"]), Some(embedded.clone())),
                "embedded.kompress-connections.json", Some(&embedded)),
            ("disabled.kompress-profile.json", profile_json(json!([]), None), "disabled.kompress-connections.json", None),
            ("plain.json", enabled.clone(), "plain.kompress-connections.json", None),
            (".kompress-profile.json", enabled.clone(), ".kompress-connections.json", None),
            ("parent.kompress-profile.json/plain.json", enabled.clone(), "parent.kompress-connections.json", None),
            ("nested.kompress-profile.json/plain.json", enabled.clone(),
                "nested.kompress-connections.json/plain.json", None),
        ] {
            let path = folder.write(name, &profile);
            folder.write(sibling, &connections_json("Sibling"));
            let loaded = read_blueprint(path, None).unwrap();
            assert_eq!(connections(&loaded), expected, "{name}");
            assert_eq!(loaded.connections_path, None, "{name}");
        }
    }

    #[test]
    fn only_the_file_name_is_changed_to_find_sibling_connections() {
        let folder = Folder::new();
        let profile = folder.write(
            "year.kompress-profile.json/sales.kompress-profile.json", &profile_json(json!(["connect_tables"]), None),
        );
        let sibling = folder.write(
            "year.kompress-profile.json/sales.kompress-connections.json", &connections_json("Invoice"),
        );
        assert_eq!(read_blueprint(profile, None).unwrap().connections_path, Some(sibling));
    }

    #[test]
    fn chosen_connections_take_precedence_over_the_sibling() {
        let folder = Folder::new();
        let profile = folder.write("sales.kompress-profile.json", &profile_json(json!(["connect_tables"]), None));
        folder.write("sales.kompress-connections.json", "not json");
        let chosen = folder.write("chosen.json", &connections_json("Chosen"));
        let loaded = read_blueprint(profile, Some(chosen.clone())).unwrap();
        assert_eq!(connections(&loaded), Some(&json!([{ "name": "Chosen" }])));
        assert_eq!(loaded.connections_path, Some(chosen));
    }

    #[test]
    fn broken_sibling_connections_are_refused() {
        let folder = Folder::new();
        let profile = folder.write("sales.kompress-profile.json", &profile_json(json!(["connect_tables"]), None));
        let mut newer: Value = serde_json::from_str(&connections_json("Invoice")).unwrap();
        newer["version"] = json!(2);
        for contents in ["not json".to_owned(), newer.to_string()] {
            folder.write("sales.kompress-connections.json", &contents);
            let error = read_blueprint(profile.clone(), None).unwrap_err();
            assert_eq!(error, translated("blueprint-invalid-pair", json!({})), "{contents}");
        }
    }

    #[test]
    fn profile_alone_is_read_without_its_sibling_connections() {
        let folder = Folder::new();
        let profile = folder.write("sales.kompress-profile.json", &profile_json(json!(["connect_tables"]), None));
        folder.write("sales.kompress-connections.json", "not json");
        let blueprint = read_profile(&profile).unwrap();
        assert!(!blueprint.profile.settings.contains_key("table_connections"));
    }
}
