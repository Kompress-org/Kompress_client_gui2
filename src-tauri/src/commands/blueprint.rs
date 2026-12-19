//! Reads profile blueprint files and turns their tables into builder drafts.
//! The server checks a blueprint again when it plans or imports it.

use std::collections::{BTreeMap, BTreeSet};

use common::alias::{canonical_alias, canonical_table_name};
use common::blueprint::{Blueprint, ColumnDeclaration, ParseError, ScriptEnforcement, TableDeclaration};
use common::field_type::FieldType;
use common::money::MoneyRounding;
use common::proto::kompress::table_definition::{
    AccountingDefinition, ColumnTypeSpelling, ConversionDefinition, LedgerPostingDefinition,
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

fn load_blueprint(path: String) -> Result<Blueprint, String> {
    let json = std::fs::read_to_string(&path).map_err(crate::commands::command_error)?;
    common::blueprint::parse(&json).map_err(parse_error)
}

/// Suggestions are review metadata. They are never part of the import payload.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueprintReview {
    blueprint: Blueprint,
    copy_suggestions: Vec<CopySuggestion>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct CopySuggestion {
    table_index: usize,
    column: String,
    link_column: String,
    source_table_index: usize,
    source_column: String,
    enforcement: ScriptEnforcement,
}

#[tauri::command]
pub fn read_blueprint(path: String) -> Result<BlueprintReview, String> {
    let blueprint = load_blueprint(path)?;
    Ok(BlueprintReview { copy_suggestions: copy_suggestions(&blueprint), blueprint })
}

// An ambiguous name must never resolve to the first or last declaration by accident.
fn unique_indices<K: Ord>(names: impl Iterator<Item = K>) -> BTreeMap<K, Option<usize>> {
    let mut indices = BTreeMap::new();
    for (index, name) in names.enumerate() {
        indices.entry(name).and_modify(|slot| *slot = None).or_insert(Some(index));
    }
    indices
}

fn plain_scalar(column: &ColumnDeclaration) -> bool {
    matches!(column.field_type,
        Some(FieldType::Text | FieldType::Boolean | FieldType::Int | FieldType::BigInt
            | FieldType::Numeric | FieldType::Money | FieldType::Date | FieldType::Period
            | FieldType::Time(_) | FieldType::Instant(_) | FieldType::RawDateTime(_)
            | FieldType::Duration(_) | FieldType::EmailAddress | FieldType::Gtin8
            | FieldType::Gtin12 | FieldType::Gtin13 | FieldType::Gtin14))
        && column.linked_value.is_none()
        && column.row_currency.is_none()
        && column.conversion.is_none()
        && column.accounting.is_none()
        && !column.quantity_ledger
        && column.boolean_ledger.is_none()
        && column.ledger_postings.is_empty()
}

fn currency<'a>(table: &'a TableDeclaration, column: &'a ColumnDeclaration) -> Option<&'a str> {
    column.currency.as_deref().or(table.default_currency.as_deref()).filter(|s| !s.is_empty())
}

fn copy_suggestions(blueprint: &Blueprint) -> Vec<CopySuggestion> {
    let tables = unique_indices(blueprint.tables.iter().map(|t| (t.global, canonical_table_name(&t.name))));
    let resolve_table = |global: bool, name: &str| {
        let name = canonical_table_name(name);
        // Fall back to global only if the local name is absent, never if it is ambiguous.
        tables.get(&(global, name.clone())).or_else(|| tables.get(&(true, name))).copied().flatten()
    };
    let columns = blueprint.tables.iter().map(|table| {
        unique_indices(table.columns.iter().map(|c| canonical_alias(&c.name)))
    }).collect::<Vec<_>>();
    let resolve_column = |table: usize, alias: &str| {
        if alias.is_empty() { return None; }
        let index = columns[table].get(alias).copied().flatten()?;
        Some(&blueprint.tables[table].columns[index])
    };
    let mut suggestions = Vec::new();
    for (table_index, table) in blueprint.tables.iter().enumerate() {
        if !table.create || table.scripts.is_empty()
            || resolve_table(table.global, &table.name) != Some(table_index)
        {
            continue;
        }
        let indexed = table.indexes.iter().map(|name| canonical_alias(name)).collect::<BTreeSet<_>>();
        let scripts = unique_indices(table.scripts.iter().map(|s| canonical_alias(&s.column)));
        suggestions.extend(table.scripts.iter().filter_map(|script| {
            let (link_name, source_name) = common::steel::formula::direct_linked_column(&script.script)?;
            let target = canonical_alias(&script.column);
            scripts.get(&target).copied().flatten()?;
            let output = resolve_column(table_index, &target)?;
            let link = resolve_column(table_index, &canonical_alias(&link_name))?;
            let FieldType::Link(name) = link.field_type.as_ref()? else { return None };
            if link.link_mode != LinkMode::Copied || link.linked_value.is_some()
                || output.unique || indexed.contains(&target) || !plain_scalar(output)
            {
                return None;
            }

            let source_table_index = resolve_table(table.global, name)?;
            let source_table = &blueprint.tables[source_table_index];
            if table_index == source_table_index || !source_table.create {
                return None;
            }
            let source = resolve_column(source_table_index, &canonical_alias(&source_name))?;
            if !plain_scalar(source) || source.field_type != output.field_type || source.rounding != output.rounding {
                return None;
            }
            // A linked field inherits the source currency. Never suggest an implicit conversion.
            if output.field_type == Some(FieldType::Money)
                && currency(table, output)? != currency(source_table, source)?
            {
                return None;
            }
            Some(CopySuggestion {
                table_index,
                column: output.name.clone(),
                link_column: link.name.clone(),
                source_table_index,
                source_column: source.name.clone(),
                enforcement: script.enforcement,
            })
        }));
    }
    suggestions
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
    let blueprint = load_blueprint(path)?;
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
            "format": common::blueprint::FORMAT, "version": 5,
            "source_profile": "dev", "profile": { "description": null, "is_active": true },
            "tables": [table], "reports": [], "modules": [], "module_tables": [],
        }).to_string()).unwrap()
    }

    fn prod9_copies() -> Blueprint {
        let mut source = blueprint(json!({
            "name": "Vydaj", "default_currency": "EUR",
            "columns": [
                { "name": "Karta", "field_type": "link(Skladova_karta)", "link_mode": "Copied" },
                { "name": "Sarza", "field_type": "text" },
                { "name": "Cena", "field_type": "money", "currency": "EUR" }
            ],
            "scripts": [
                { "column": "Sarza", "script": r#"(steel_get_column "Karta" "Sarza")"#, "enforcement": "overridable" },
                { "column": "Cena", "script": r#"(steel_get_column "Karta" "PC")"#, "enforcement": "overridable" }
            ]
        }));
        source.tables.extend(blueprint(json!({
            "name": "Skladova_karta", "default_currency": "EUR",
            "columns": [
                { "name": "Sarza", "field_type": "text" },
                { "name": "PC", "field_type": "money", "currency": "EUR" }
            ]
        })).tables);
        source
    }

    #[test]
    fn prod9_suggestions_preserve_the_original_scripts_and_enforcement() {
        let mut source = prod9_copies();
        let review = BlueprintReview { copy_suggestions: copy_suggestions(&source), blueprint: source.clone() };
        let json = serde_json::to_value(review).unwrap();
        assert_eq!(json["blueprint"], serde_json::to_value(&source).unwrap());
        assert_eq!(json["copySuggestions"], json!([
            { "tableIndex": 0, "column": "Sarza", "linkColumn": "Karta", "sourceTableIndex": 1,
              "sourceColumn": "Sarza", "enforcement": "overridable" },
            { "tableIndex": 0, "column": "Cena", "linkColumn": "Karta", "sourceTableIndex": 1,
              "sourceColumn": "PC", "enforcement": "overridable" }
        ]));

        source.tables[0].scripts[1].script = "@karta.pc".into();
        source.tables[0].scripts[1].enforcement = ScriptEnforcement::Strict;
        source.tables[1].columns[1].currency = None;
        let suggestions = copy_suggestions(&source);
        assert_eq!(suggestions[1].enforcement, ScriptEnforcement::Strict);
        assert_eq!(suggestions[1].source_column, "PC");
    }

    #[test]
    fn copy_suggestions_require_one_unambiguous_cross_table_read() {
        let mut source = prod9_copies();
        source.tables[0].scripts.remove(0);
        for script in ["@Sarza", "@Vydaj.Cena", "@Karta.Missing", "(money-mul @Karta.PC 2)", "@Karta.PC @Sarza"] {
            source.tables[0].scripts[0].script = script.into();
            assert!(copy_suggestions(&source).is_empty(), "{script}");
        }
        source.tables[0].scripts[0].script = "@Karta.PC".into();
        source.tables[1].columns.push(ColumnDeclaration::new("pc", FieldType::Money));
        assert!(copy_suggestions(&source).is_empty());
        source.tables[1].columns.pop();
        source.tables[0].columns[0].link_mode = LinkMode::Lookup;
        assert!(copy_suggestions(&source).is_empty());
        source.tables[0].columns[0].link_mode = LinkMode::Copied;
        source.tables[0].columns[0].field_type = Some(FieldType::Link("Vydaj".into()));
        source.tables[0].scripts[0].script = "@Karta.Cena".into();
        assert!(copy_suggestions(&source).is_empty());
    }

    #[test]
    fn copy_suggestions_resolve_tables_in_the_declaring_scope() {
        let mut source = prod9_copies();
        let mut global = source.tables[1].clone();
        global.global = true;
        source.tables.push(global);
        assert_eq!(copy_suggestions(&source)[0].source_table_index, 1);
        source.tables[0].global = true;
        assert_eq!(copy_suggestions(&source)[0].source_table_index, 2);
        source.tables[0].global = false;
        source.tables.push(source.tables[1].clone());
        assert!(copy_suggestions(&source).is_empty());
    }

    #[test]
    fn copy_suggestions_skip_unsupported_or_mismatched_declarations() {
        let mut source = prod9_copies();
        source.tables[0].columns[1].field_type = Some(FieldType::Phone);
        source.tables[1].columns[0].field_type = Some(FieldType::Phone);
        source.tables[1].columns[1].currency = Some("USD".into());
        assert!(copy_suggestions(&source).is_empty());
        source.tables[1].columns[1].currency = Some("EUR".into());
        source.tables[1].columns[1].quantity_ledger = true;
        assert!(copy_suggestions(&source).is_empty());
        source.tables[1].columns[1].quantity_ledger = false;
        source.tables[0].columns[2].unique = true;
        assert!(copy_suggestions(&source).is_empty());
        source.tables[0].columns[2].unique = false;
        assert_eq!(copy_suggestions(&source).len(), 1);
        source.tables[0].indexes.push("cEnA".into());
        assert!(copy_suggestions(&source).is_empty());
    }

    fn types() -> Vec<ColumnType> {
        vec![
            ColumnType { name: "money".into(), declarable: true, ..Default::default() },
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
    fn advanced_creation_settings_use_the_common_request_contract() {
        let source = blueprint(json!({ "name": "orders", "columns": [
            { "name": "Amount", "field_type": "money", "row_currency": {
                "column": "Currency", "fill": { "kind": "locked_to_source", "source": {
                    "link_column": "Customer", "source_column": "Currency" } } },
              "conversion": { "column": "Converted", "target_currency": "USD", "date_column": "Date" },
              "ledger_postings": [{ "link_column": "Customer", "target_column": "Balance", "date_column": "Date" }] },
            { "name": "Paid", "field_type": "boolean", "boolean_ledger": "all" },
        ] }));
        let draft = table_draft(&source, 0, &types()).unwrap();
        let definition = source.tables[0].columns[0].to_definition();
        assert_eq!(draft.columns[0].row_currency, definition.row_currency);
        assert_eq!(draft.columns[0].conversion, definition.conversion);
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
