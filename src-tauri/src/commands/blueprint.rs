//! Reads profile blueprint files and turns their tables into builder drafts.
//! The server checks a blueprint again when it plans or imports it.

use std::collections::BTreeMap;

use common::blueprint::{Blueprint, ParseError};
use common::field_type::FieldType;
use common::money::MoneyRounding;
use common::proto::kompress::table_definition::{
    AccountingDefinition, ColumnTypeSpelling, ConversionDefinition, ExchangeRateDefinition, LedgerPostingDefinition,
    LinkMode, RowCurrencyDefinition,
};
use common::proto::kompress::table_definition::list_column_types_response::ColumnType;
use serde::Serialize;
use tauri::State;

use crate::state::AppState;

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

#[tauri::command]
pub fn read_blueprint(path: String) -> Result<Blueprint, String> {
    let json = std::fs::read_to_string(&path).map_err(crate::commands::command_error)?;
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
    conversion: Option<ConversionDefinition>,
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
    let blueprint = read_blueprint(path)?;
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
                conversion: definition.conversion,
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
            "format": common::blueprint::FORMAT, "version": common::blueprint::VERSION,
            "source_profile": "dev", "profile": { "description": null, "is_active": true },
            "tables": [table], "reports": [], "modules": [], "module_tables": [],
        }).to_string()).unwrap()
    }

    fn types() -> Vec<ColumnType> {
        vec![
            ColumnType { name: "money".into(), declarable: true, ..Default::default() },
            ColumnType { name: "exchange_rate".into(), declarable: true, ..Default::default() },
            ColumnType { name: "boolean".into(), declarable: true, ..Default::default() },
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
    fn named_and_inherited_rate_choices_survive_the_table_draft() {
        let source = blueprint(json!({ "name": "lines", "columns": [
            { "name": "Net", "field_type": "money", "currency": "CZK",
              "conversion": { "column": "Net EUR", "rate_column": "Line quote" } },
            { "name": "Line quote", "field_type": "exchange_rate",
              "exchange_rate": { "source_currency": "CZK", "target_currency": "EUR",
                  "owner_rate_column": "Invoice" } }
        ] }));
        let draft = table_draft(&source, 0, &types()).unwrap();
        assert_eq!(draft.columns[0].conversion.as_ref().unwrap().rate_column, "Line quote");
        assert_eq!(draft.columns[1].field_type, "exchange_rate");
        assert_eq!(draft.columns[1].link_mode, None);
        let rate = draft.columns[1].exchange_rate.as_ref().unwrap();
        assert_eq!(rate.owner_rate_column, "Invoice");
        assert!(rate.date_column.is_empty());
    }

    #[test]
    fn advanced_creation_settings_use_the_common_request_contract() {
        let source = blueprint(json!({ "name": "orders", "columns": [
            { "name": "Amount", "field_type": "money", "row_currency": {
                "column": "Currency", "fill": { "kind": "locked_to_source", "source": {
                    "link_column": "Customer", "source_column": "Currency" } } },
              "conversion": { "column": "Converted", "rate_column": "Settlement",
                  "ledger_postings": [{ "link_column": "Customer", "target_column": "Balance USD" }] },
              "ledger_postings": [{ "link_column": "Customer", "target_column": "Balance", "date_column": "Date" }] },
            { "name": "Paid", "field_type": "boolean", "boolean_ledger": "all" },
            { "name": "Settlement", "field_type": "exchange_rate",
              "exchange_rate": { "source_currency_column": "Currency", "target_currency": "USD", "date_column": "Date" } },
        ] }));
        let draft = table_draft(&source, 0, &types()).unwrap();
        let definition = source.tables[0].columns[0].to_definition();
        assert_eq!(draft.columns[0].row_currency, definition.row_currency);
        assert_eq!(draft.columns[0].conversion, definition.conversion);
        assert_eq!(draft.columns[0].conversion.as_ref().unwrap().ledger_postings[0].target_column, "Balance USD");
        assert_eq!(draft.columns[0].ledger_postings, definition.ledger_postings);
        assert_eq!(draft.columns[1].boolean_ledger, 2);
    }

    #[test]
    fn unavailable_form_types_are_named_and_missing_tables_are_refused() {
        let source = blueprint(json!({ "name": "notes", "columns": [{ "name": "Note", "field_type": "text" }] }));
        assert_eq!(table_draft(&source, 0, &types()), Err(Unsupported("Note: text".into())));
        assert_eq!(table_draft(&source, 1, &types()), Err(Unsupported("table".into())));
    }
}
