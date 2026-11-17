//! Reads profile blueprint files and turns their tables into builder drafts.
//! The server checks a blueprint again when it plans or imports it.

use std::collections::{BTreeMap, HashSet};

use common::blueprint::{Blueprint, ColumnContract, ParseError, TableContract};
use common::field_type::{AccountingField, FieldType};
use common::proto::komp_ac::table_definition::ColumnTypeSpelling;
use common::proto::komp_ac::table_definition::list_column_types_response::ColumnType;
use common::proto::komp_ac::table_definition::list_column_types_response::column_type::GeneratedColumn;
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

/// Reads the blueprint file at `path`.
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
    required: bool,
    unique: bool,
    rounded: bool,
    currency: String,
    compound: bool,
}

#[derive(Debug, PartialEq, Serialize)]
struct DraftLinkedValue {
    link_column: String,
    source_column: String,
    mode: i32,
}

/// The parts of a stored column declaration the form takes over.
#[derive(Default, serde::Deserialize)]
struct StoredColumn {
    rounding: i32,
    currency: String,
    quantity_ledger: bool,
    required: bool,
    #[serde(default)]
    unique: bool,
    boolean_ledger: i32,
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
    if !table.ledger_postings.is_empty() {
        return unsupported("ledger_postings");
    }
    let indexes = string_list(&table.indexes_json)?;
    let mut draft = Draft {
        table,
        types,
        indexes: &indexes,
        aliases: BTreeMap::new(),
        consumed: HashSet::new(),
        claimed_aliases: HashSet::new(),
        columns: Vec::new(),
    };
    let accounting = accounting_columns(table)?;

    for column in &table.columns {
        let physical = column.physical_name.as_str();
        if draft.consumed.contains(physical) {
            continue;
        }
        if let Some(accounting) = &accounting
            && accounting.values().any(|source| source == physical)
        {
            let (Some(debit), Some(credit)) = (accounting.get("debit"), accounting.get("credit"))
            else {
                return unsupported("accounting");
            };
            let debit = draft.stored(debit)?;
            let credit = draft.stored(credit)?;
            if debit.currency != credit.currency || debit.rounding != credit.rounding {
                return unsupported("accounting");
            }
            draft.add(
                "accounting",
                Some(FieldType::Accounting(AccountingField::Accounting)),
                &StoredColumn {
                    rounding: debit.rounding,
                    currency: debit.currency,
                    ..Default::default()
                },
                None,
                None,
            )?;
            for (role, source) in accounting {
                let column = draft.mapping(source)?;
                draft.alias(role, column)?;
            }
            continue;
        }
        if column.generated_from_physical_column.is_some() {
            continue;
        }
        let field_type = &column.field_type;
        let account_currency = FieldType::Accounting(AccountingField::AccountCurrency);
        let account = FieldType::Accounting(AccountingField::Account);
        if *field_type == account_currency
            && table.columns.iter().any(|candidate| candidate.field_type == account)
        {
            continue;
        }
        let stored = draft.stored(physical)?;
        if let Some(projection) = table
            .projections
            .iter()
            .find(|projection| projection.output_physical_column == physical)
        {
            let Some(link) = table
                .links
                .iter()
                .find(|link| link.physical_column == projection.link_physical_column)
            else {
                return unsupported(&column.display_name);
            };
            let source_column = blueprint
                .tables
                .iter()
                .find(|candidate| {
                    candidate.global == link.target_global
                        && candidate.name.to_lowercase() == link.target_table.to_lowercase()
                })
                .and_then(|source| {
                    source.columns.iter().find(|candidate| {
                        candidate.physical_name == projection.source_physical_column
                    })
                });
            let Some(source_column) = source_column else {
                return unsupported(&column.display_name);
            };
            let linked_value = DraftLinkedValue {
                link_column: draft.mapping(&projection.link_physical_column)?.display_name.clone(),
                source_column: source_column.display_name.clone(),
                mode: projection.mode as i32,
            };
            draft.add(&column.display_name, None, &stored, Some(linked_value), None)?;
        } else {
            let link = table.links.iter().find(|link| link.physical_column == physical);
            let declared = match link {
                Some(link) => FieldType::Link(link.target_table.clone()),
                None => field_type.clone(),
            };
            draft.add(
                &column.display_name,
                Some(declared),
                &stored,
                None,
                link.map(|link| link.mode as i32),
            )?;
        }
        draft.consumed.insert(physical.to_string());
        let companions = table.columns.iter().filter(|candidate| {
            candidate.generated_from_physical_column.as_deref() == Some(physical)
                || (*field_type == account && candidate.field_type == account_currency)
        });
        for companion in companions {
            if draft.consumed.contains(companion.physical_name.as_str()) {
                continue;
            }
            let defaults = draft
                .generated(field_type)
                .into_iter()
                .filter(|generated| {
                    FieldType::parse(&generated.field_type).ok().as_ref()
                        == Some(&companion.field_type)
                })
                .collect::<Vec<_>>();
            let [only] = defaults.as_slice() else {
                return unsupported(&companion.display_name);
            };
            let name = companion_name(&only.name, field_type, &column.display_name);
            draft.alias(&name, companion)?;
        }
    }
    if table
        .columns
        .iter()
        .any(|column| !draft.consumed.contains(column.physical_name.as_str()))
    {
        return unsupported(&table.name);
    }

    let declared_names = draft
        .columns
        .iter()
        .filter(|column| !column.compound)
        .map(|column| column.name.clone())
        .collect::<HashSet<_>>();
    let mut available_names = declared_names.clone();
    let mut alias_sources = HashSet::new();
    for column in &draft.columns {
        let Ok(field_type) = FieldType::parse(&column.field_type) else {
            continue;
        };
        for generated in draft.generated(&field_type) {
            let name = companion_name(&generated.name, &field_type, &column.name);
            available_names.insert(draft.aliases.get(&name).cloned().unwrap_or(name.clone()));
            alias_sources.insert(name);
        }
    }
    if let Some(source) = draft.aliases.keys().find(|source| !alias_sources.contains(*source)) {
        return unsupported(source.clone());
    }
    if let Some(name) = indexes
        .iter()
        .chain(&table.row_display_columns)
        .find(|name| !available_names.contains(*name))
    {
        return unsupported(name.clone());
    }
    let generated_indexes = indexes
        .iter()
        .filter(|name| {
            !declared_names.contains(*name)
                && !table
                    .columns
                    .iter()
                    .find(|column| &column.display_name == *name)
                    .is_some_and(|column| automatically_indexed(&column.field_type))
        })
        .cloned()
        .collect();
    Ok(TableCreationDraft {
        table_name: table.name.clone(),
        global: table.global,
        columns: draft.columns,
        generated_aliases: draft.aliases,
        generated_indexes,
        row_display_columns: table.row_display_columns.clone(),
    })
}

struct Draft<'a> {
    table: &'a TableContract,
    types: &'a [ColumnType],
    indexes: &'a [String],
    aliases: BTreeMap<String, String>,
    consumed: HashSet<String>,
    claimed_aliases: HashSet<String>,
    columns: Vec<DraftColumn>,
}

impl<'a> Draft<'a> {
    fn mapping(&self, physical: &str) -> Result<&'a ColumnContract, Unsupported> {
        self.table
            .columns
            .iter()
            .find(|column| column.physical_name == physical)
            .map_or_else(|| unsupported(physical), Ok)
    }

    fn stored(&self, physical: &str) -> Result<StoredColumn, Unsupported> {
        let index = self
            .table
            .columns
            .iter()
            .position(|column| column.physical_name == physical);
        index
            .and_then(|index| self.table.columns_json.get(index))
            .and_then(|stored| serde_json::from_value(stored.clone()).ok())
            .map_or_else(|| unsupported(physical), Ok)
    }

    fn generated(&self, field_type: &FieldType) -> Vec<&'a GeneratedColumn> {
        column_type(self.types, field_type)
            .map(|kind| kind.generated_columns.iter().collect())
            .unwrap_or_default()
    }

    /// Adds a column; `field_type` is `None` for a linked value.
    fn add(
        &mut self,
        name: &str,
        field_type: Option<FieldType>,
        stored: &StoredColumn,
        linked_value: Option<DraftLinkedValue>,
        link_mode: Option<i32>,
    ) -> Result<(), Unsupported> {
        let meta = field_type
            .as_ref()
            .and_then(|field_type| column_type(self.types, field_type));
        if linked_value.is_none() && !meta.is_some_and(|meta| meta.declarable) {
            let spelling = field_type.as_ref().map(ToString::to_string).unwrap_or_default();
            return unsupported(format!("{name}: {spelling}"));
        }
        if stored.boolean_ledger != 0 {
            return unsupported(format!("{name}: boolean_ledger"));
        }
        if stored.rounding != 0 && stored.rounding != 1 {
            return unsupported(format!("{name}: rounding"));
        }
        let compound = linked_value.is_none() && meta.is_some_and(|meta| meta.compound);
        let indexed = !meta.is_some_and(|meta| meta.compound)
            && !field_type.as_ref().is_some_and(automatically_indexed)
            && self.indexes.iter().any(|index| index == name);
        self.columns.push(DraftColumn {
            name: name.to_string(),
            field_type: field_type.as_ref().map(ToString::to_string).unwrap_or_default(),
            link_mode,
            indexed,
            quantity_ledger: stored.quantity_ledger,
            required: stored.required,
            unique: stored.unique,
            rounded: stored.rounding == 1,
            currency: if linked_value.is_some() { String::new() } else { stored.currency.clone() },
            compound,
            linked_value,
        });
        Ok(())
    }

    fn alias(&mut self, default_name: &str, column: &ColumnContract) -> Result<(), Unsupported> {
        if !self.claimed_aliases.insert(default_name.to_string()) {
            return unsupported(default_name);
        }
        if default_name != column.display_name {
            self.aliases.insert(default_name.to_string(), column.display_name.clone());
        }
        self.consumed.insert(column.physical_name.clone());
        Ok(())
    }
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

/// The accounting columns of a table, by role, when it posts to accounting.
fn accounting_columns(
    table: &TableContract,
) -> Result<Option<BTreeMap<String, String>>, Unsupported> {
    match table.settings.get("accounting") {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(value) => serde_json::from_value(value.clone())
            .map_or_else(|_| unsupported("accounting"), Ok),
    }
}

fn string_list(value: &serde_json::Value) -> Result<Vec<String>, Unsupported> {
    serde_json::from_value(value.clone()).map_or_else(|_| unsupported("indexes"), Ok)
}

/// The server indexes accounts and links on its own.
fn automatically_indexed(field_type: &FieldType) -> bool {
    matches!(
        field_type,
        FieldType::Link(_) | FieldType::Accounting(AccountingField::Account)
    )
}

/// What a generated column is called by default: a name starting with the
/// type's own takes the declared column's name instead, such as
/// `work_phone_extension` for `phone_extension` on `work_phone`.
fn companion_name(default_name: &str, field_type: &FieldType, column_name: &str) -> String {
    match default_name.strip_prefix(&format!("{field_type}_")) {
        Some(rest) => format!("{column_name}_{rest}"),
        None => default_name.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn kind(name: &str, compound: bool, generated: &[(&str, &str)]) -> ColumnType {
        ColumnType {
            name: name.into(),
            declarable: true,
            compound,
            generated_columns: generated
                .iter()
                .map(|(name, field_type)| GeneratedColumn {
                    name: (*name).into(),
                    field_type: (*field_type).into(),
                    inherits_currency: false,
                })
                .collect(),
            ..Default::default()
        }
    }

    fn types() -> Vec<ColumnType> {
        vec![
            kind("text", false, &[]),
            kind("money", false, &[]),
            ColumnType {
                spelling: ColumnTypeSpelling::Link.into(),
                ..kind("link", false, &[])
            },
            kind("phone", false, &[("phone_ext", "phone_extension")]),
            kind("iban", false, &[("iban_bban", "iban_bban")]),
            kind("account", false, &[("Account currency", "account_currency")]),
            kind(
                "accounting",
                true,
                &[
                    ("name", "text"),
                    ("tax_point_date", "date"),
                    ("debit", "money"),
                    ("credit", "money"),
                    ("account", "link(ledger_accounts)"),
                ],
            ),
        ]
    }

    fn column(physical: &str, name: &str, field_type: &str) -> Value {
        json!({
            "ordinal": 1, "physical_name": physical, "display_name": name, "field_type": field_type,
            "rounding": "none", "currency": null, "generated_from_physical_column": null,
            "generated_role": null, "hidden_from_forms": false, "invoice_template_managed": false,
            "quantity_ledger": false, "boolean_ledger": 0, "option_aliases": [],
        })
    }

    fn generated(physical: &str, name: &str, field_type: &str, parent: &str) -> Value {
        let mut column = column(physical, name, field_type);
        column["generated_from_physical_column"] = parent.into();
        column
    }

    fn table(name: &str, columns: Vec<Value>, extra: Value) -> Value {
        let stored = columns
            .iter()
            .map(|column| {
                json!({
                    "name": column["display_name"], "field_type": column["field_type"],
                    "required": false, "rounding": 0, "currency": "", "quantity_ledger": false,
                    "boolean_ledger": 0, "link_mode": 0, "linked_value": null,
                })
            })
            .collect::<Vec<_>>();
        let mut table = json!({
            "name": name, "global": false, "create": true, "root_table": null,
            "columns_json": stored, "indexes_json": [], "row_display_columns": [],
            "default_currency": null, "columns": columns, "links": [], "projections": [],
            "conversions": [], "validations": [], "scripts": [],
        });
        for (key, value) in extra.as_object().unwrap() {
            table[key] = value.clone();
        }
        table
    }

    fn blueprint(tables: Vec<Value>) -> Blueprint {
        let json = json!({
            "format": common::blueprint::FORMAT, "version": common::blueprint::VERSION,
            "source_profile": "dev", "profile": { "description": null, "is_active": true },
            "tables": tables, "reports": [], "modules": [], "module_tables": [],
        });
        common::blueprint::parse(&json.to_string()).unwrap()
    }

    fn draft(blueprint: &Blueprint, index: usize) -> Result<TableCreationDraft, Unsupported> {
        table_draft(blueprint, index, &types())
    }

    #[test]
    fn prefills_ordinary_form_fields_using_only_creation_inputs() {
        let mut source = table(
            "invoices",
            vec![column("1", "Amount", "MONEY")],
            json!({ "indexes_json": ["Amount"], "row_display_columns": ["Amount"] }),
        );
        source["columns_json"][0] = json!({
            "name": "Amount", "field_type": "MONEY", "required": true, "rounding": 1,
            "currency": "EUR", "quantity_ledger": true, "boolean_ledger": 0, "link_mode": 0,
            "linked_value": null,
        });
        assert_eq!(
            draft(&blueprint(vec![source]), 0).unwrap(),
            TableCreationDraft {
                table_name: "invoices".into(),
                global: false,
                columns: vec![DraftColumn {
                    name: "Amount".into(),
                    field_type: "money".into(),
                    link_mode: None,
                    linked_value: None,
                    indexed: true,
                    quantity_ledger: true,
                    required: true,
                    unique: false,
                    rounded: true,
                    currency: "EUR".into(),
                    compound: false,
                }],
                generated_aliases: BTreeMap::new(),
                generated_indexes: vec![],
                row_display_columns: vec!["Amount".into()],
            }
        );
    }

    #[test]
    fn links_and_projections_are_resolved_to_public_names() {
        let source = table(
            "customers",
            vec![column("8", "Customer name", "TEXT")],
            json!({ "global": true }),
        );
        let target = table(
            "invoices",
            vec![
                column("1", "Customer", "link(customers)"),
                column("2", "Customer title", "TEXT"),
            ],
            json!({
                "links": [{ "physical_column": "1", "target_table": "customers",
                    "target_global": true, "mode": "Lookup" }],
                "projections": [{ "output_physical_column": "2", "link_physical_column": "1",
                    "source_physical_column": "8", "mode": "Copied" }],
            }),
        );
        let draft = draft(&blueprint(vec![source, target]), 1).unwrap();
        assert_eq!(draft.columns[0].field_type, "link(customers)");
        assert_eq!(
            draft.columns[1].linked_value,
            Some(DraftLinkedValue {
                link_column: "Customer".into(),
                source_column: "Customer name".into(),
                mode: common::proto::komp_ac::table_definition::LinkMode::Copied as i32,
            })
        );
        assert_eq!(draft.columns[1].field_type, "");
    }

    #[test]
    fn phone_and_iban_companions_become_generated_aliases() {
        let source = table(
            "contacts",
            vec![
                column("1", "Telephone", "PHONE"),
                generated("2", "Extension", "phone_extension", "1"),
                column("3", "Bank", "IBAN"),
                generated("4", "Bank account", "iban_bban", "3"),
            ],
            json!({ "indexes_json": ["Extension"], "row_display_columns": ["Bank account", "Telephone"] }),
        );
        let draft = draft(&blueprint(vec![source]), 0).unwrap();
        let types = draft
            .columns
            .iter()
            .map(|column| column.field_type.as_str())
            .collect::<Vec<_>>();
        assert_eq!(types, ["phone", "iban"]);
        assert_eq!(
            draft.generated_aliases,
            BTreeMap::from([
                ("Telephone_ext".into(), "Extension".into()),
                ("Bank_bban".into(), "Bank account".into()),
            ])
        );
        assert_eq!(draft.generated_indexes, ["Extension"]);
        assert_eq!(draft.row_display_columns, ["Bank account", "Telephone"]);
    }

    #[test]
    fn accounting_becomes_one_compound_row_and_generated_aliases() {
        let mut source = table(
            "journal",
            vec![
                column("1", "Title", "TEXT"),
                column("2", "Tax date", "DATE"),
                column("3", "Debit EUR", "MONEY"),
                column("4", "Credit EUR", "MONEY"),
                column("account_id", "Account", "link(ledger_accounts)"),
            ],
            json!({
                "accounting": { "name": "1", "tax_point_date": "2", "debit": "3", "credit": "4",
                    "account": "account_id" },
                "links": [{ "physical_column": "account_id", "target_table": "ledger_accounts",
                    "target_global": false, "mode": "Lookup" }],
                "indexes_json": ["Debit EUR", "Account"], "row_display_columns": ["Title"],
            }),
        );
        for index in [2, 3] {
            source["columns_json"][index]["currency"] = "EUR".into();
            source["columns_json"][index]["rounding"] = 1.into();
        }
        let draft = draft(&blueprint(vec![source]), 0).unwrap();
        assert_eq!(draft.columns.len(), 1);
        assert_eq!(draft.columns[0].field_type, "accounting");
        assert_eq!(draft.columns[0].currency, "EUR");
        assert!(draft.columns[0].rounded);
        assert!(draft.columns[0].compound);
        assert_eq!(
            draft.generated_aliases,
            BTreeMap::from([
                ("name".into(), "Title".into()),
                ("tax_point_date".into(), "Tax date".into()),
                ("debit".into(), "Debit EUR".into()),
                ("credit".into(), "Credit EUR".into()),
                ("account".into(), "Account".into()),
            ])
        );
        assert_eq!(draft.generated_indexes, ["Debit EUR"]);
    }

    #[test]
    fn an_account_currency_is_generated_by_the_account() {
        let mut account = table(
            "accounts",
            vec![
                column("1", "Number", "ACCOUNT"),
                column("2", "Currency", "account_currency"),
            ],
            json!({}),
        );
        let first = draft(&blueprint(vec![account.clone()]), 0).unwrap();
        assert_eq!(first.columns.len(), 1);
        assert_eq!(
            first.generated_aliases,
            BTreeMap::from([("Account currency".into(), "Currency".into())])
        );
        account["indexes_json"] = json!(["Currency"]);
        let indexed = draft(&blueprint(vec![account]), 0).unwrap();
        assert_eq!(indexed.generated_indexes, ["Currency"]);
    }

    #[test]
    fn unresolved_generated_fields_are_reported_instead_of_dropped() {
        for source in [
            table(
                "orphan",
                vec![generated("1", "Extension", "phone_extension", "missing")],
                json!({}),
            ),
            table(
                "missing_display",
                vec![column("1", "Name", "TEXT")],
                json!({ "row_display_columns": ["Removed column"] }),
            ),
        ] {
            assert!(draft(&blueprint(vec![source]), 0).is_err());
        }
        let phone = table(
            "contacts",
            vec![
                column("1", "Telephone", "PHONE"),
                generated("2", "Extension", "phone_extension", "1"),
            ],
            json!({}),
        );
        let without_companions = [kind("phone", false, &[])];
        assert!(table_draft(&blueprint(vec![phone.clone()]), 0, &without_companions).is_err());
        let mut twice = phone;
        let second = generated("3", "Second extension", "phone_extension", "1");
        twice["columns"].as_array_mut().unwrap().push(second);
        let mut stored = twice["columns_json"][1].clone();
        stored["name"] = "Second extension".into();
        twice["columns_json"].as_array_mut().unwrap().push(stored);
        assert!(draft(&blueprint(vec![twice]), 0).is_err());
    }

    #[test]
    fn link_modes_are_preserved_in_creation_drafts() {
        for (mode, link_mode) in [("Lookup", 0), ("Copied", 1)] {
            let mut source = table(
                "orders",
                vec![column("1", "Customer", "link(customers)")],
                json!({ "links": [{ "physical_column": "1", "target_table": "customers",
                    "target_global": false, "mode": mode }] }),
            );
            source["columns_json"][0]["link_mode"] = link_mode.into();
            let draft = draft(&blueprint(vec![source]), 0).unwrap();
            assert_eq!(draft.columns[0].link_mode, Some(link_mode));
        }
    }
}
