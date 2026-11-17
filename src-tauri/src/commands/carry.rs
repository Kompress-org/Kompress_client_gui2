use common::field_type::FieldType;
use komp_app::field_behaviour::FieldBehaviour;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use toml_edit::{DocumentMut, Item, Table};

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct CarryMapping {
    pub rule: FieldBehaviour,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

pub type CarryTransfers = BTreeMap<String, BTreeMap<String, CarryMapping>>;

#[derive(Default, Deserialize)]
struct CarryTable {
    #[serde(default)]
    fields: BTreeMap<String, FieldBehaviour>,
    #[serde(default)]
    children: BTreeMap<String, BTreeMap<String, String>>,
    #[serde(default)]
    transfers: CarryTransfers,
}

#[derive(Default, Deserialize)]
struct CarryDocument {
    #[serde(default)]
    tables: BTreeMap<String, CarryTable>,
}

fn validate(transfers: &CarryTransfers) -> Result<(), String> {
    for (destination, mappings) in transfers {
        if destination != "self" {
            let relationship = destination
                .strip_prefix("child:")
                .or_else(|| destination.strip_prefix("link:"))
                .ok_or("Carry destination must be self, child:table/field or link:table/field")?;
            let parts = relationship.split('/').collect::<Vec<_>>();
            if parts.len() != 2 || parts.iter().any(|part| part.trim().is_empty()) {
                return Err("Invalid carry destination".into());
            }
        }
        for (field, mapping) in mappings {
            if field.trim().is_empty() {
                return Err("Carry destination field must not be empty".into());
            }
            if matches!(mapping.rule, FieldBehaviour::Copy | FieldBehaviour::Increment)
                && mapping
                    .source
                    .as_ref()
                    .is_none_or(|source| source.trim().is_empty())
            {
                return Err(format!("Carry rule for {field} needs a source field"));
            }
        }
    }
    Ok(())
}

fn rules_from_text(text: &str, table_path: &str) -> Result<CarryTransfers, String> {
    let mut document: CarryDocument =
        toml::from_str(text).map_err(|error| format!("Invalid form_navigation.toml: {error}"))?;
    let table = document.tables.remove(table_path).unwrap_or_default();
    let mut rules = CarryTransfers::new();
    if !table.fields.is_empty() {
        rules.insert(
            "self".into(),
            table
                .fields
                .into_iter()
                .map(|(field, rule)| {
                    let source = matches!(rule, FieldBehaviour::Copy | FieldBehaviour::Increment)
                        .then(|| field.clone());
                    (field, CarryMapping { rule, source })
                })
                .collect(),
        );
    }
    for (relationship, mappings) in table.children {
        rules.insert(
            format!("child:{relationship}"),
            mappings
                .into_iter()
                .map(|(field, source)| {
                    (
                        field,
                        CarryMapping {
                            rule: FieldBehaviour::Copy,
                            source: Some(source),
                        },
                    )
                })
                .collect(),
        );
    }
    for (destination, mappings) in table.transfers {
        rules.entry(destination).or_default().extend(mappings);
    }
    validate(&rules)?;
    Ok(rules)
}

fn read_config() -> Result<String, String> {
    match std::fs::read_to_string(super::settings::form_navigation_file()?) {
        Ok(text) => Ok(text),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(error) => Err(format!("Failed to read form_navigation.toml: {error}")),
    }
}

#[tauri::command]
pub fn get_carry_rules(table_path: String) -> Result<CarryTransfers, String> {
    rules_from_text(&read_config()?, &table_path)
}

fn update_config(
    text: &str,
    table_path: &str,
    transfers: &CarryTransfers,
    expected: &CarryTransfers,
) -> Result<String, String> {
    if table_path.trim().is_empty() {
        return Err("Select a table first".into());
    }
    validate(transfers)?;
    let current = rules_from_text(text, table_path)?;
    if &current != expected {
        return Err("Carry rules changed outside this editor. Reopen it before saving.".into());
    }
    let mut document = text
        .parse::<DocumentMut>()
        .map_err(|error| error.to_string())?;
    if document.get("tables").is_none() {
        document["tables"] = Item::Table(Table::new());
    }
    let tables = document["tables"]
        .as_table_mut()
        .ok_or("Invalid tables configuration")?;
    let table = tables
        .entry(table_path)
        .or_insert_with(|| Item::Table(Table::new()))
        .as_table_mut()
        .ok_or("Invalid table configuration")?;
    for destination in current
        .keys()
        .chain(transfers.keys())
        .collect::<std::collections::BTreeSet<_>>()
    {
        if current.get(destination) == transfers.get(destination) {
            continue;
        }
        if destination == "self" {
            table.remove("fields");
        }
        if let Some(relationship) = destination.strip_prefix("child:") {
            if let Some(children) = table.get_mut("children").and_then(Item::as_table_like_mut) {
                children.remove(relationship);
            }
        }
        if !table.contains_key("transfers") {
            table["transfers"] = Item::Table(Table::new());
        }
        let destinations = table["transfers"]
            .as_table_mut()
            .ok_or("Invalid carry transfers configuration")?;
        if let Some(mappings) = transfers.get(destination) {
            let serialized = toml::to_string(mappings).map_err(|error| error.to_string())?;
            let parsed = serialized
                .parse::<DocumentMut>()
                .map_err(|error| error.to_string())?;
            destinations.insert(destination, Item::Table(parsed.as_table().clone()));
        } else {
            destinations.remove(destination);
        }
    }
    let updated = document.to_string();
    rules_from_text(&updated, table_path)?;
    Ok(updated)
}

#[tauri::command]
pub fn save_carry_rules(
    table_path: String,
    transfers: CarryTransfers,
    expected: CarryTransfers,
) -> Result<CarryTransfers, String> {
    let text = read_config()?;
    let updated = update_config(&text, &table_path, &transfers, &expected)?;
    let path = super::settings::form_navigation_file()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    std::fs::write(path, &updated)
        .map_err(|error| format!("Failed to write form_navigation.toml: {error}"))?;
    rules_from_text(&updated, &table_path)
}

/// The rules each field may take, keyed like `field_types`: a field type
/// spelling per field, as the profile declares it.
#[tauri::command]
pub fn carry_rule_options(
    field_types: BTreeMap<String, String>,
) -> Result<BTreeMap<String, Vec<FieldBehaviour>>, String> {
    field_types
        .into_iter()
        .map(|(field, spelling)| {
            let field_type = FieldType::parse(&spelling).map_err(|error| error.to_string())?;
            let rules = FieldBehaviour::ALL
                .into_iter()
                .filter(|rule| rule.fits(&field_type))
                .collect();
            Ok((field, rules))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_tui_rules_and_preserves_other_configuration_when_mapping_changes() {
        let text = "# keep\nunfiltered_navigation = 'position'\n[tables.'p/orders']\nunfiltered_navigation = 'id'\n[tables.'p/orders'.fields]\nnumber = '+1'\n[tables.'p/other'.fields]\nname = 'sticky'\n";
        let expected = rules_from_text(text, "p/orders").unwrap();
        assert_eq!(expected["self"]["number"].source.as_deref(), Some("number"));
        let mut next = expected.clone();
        next.get_mut("self").unwrap().insert(
            "description".into(),
            CarryMapping {
                rule: FieldBehaviour::Copy,
                source: Some("number".into()),
            },
        );
        let updated = update_config(text, "p/orders", &next, &expected).unwrap();
        assert!(updated.starts_with("# keep\nunfiltered_navigation = 'position'"));
        assert!(updated.contains("unfiltered_navigation = 'id'"));
        assert_eq!(rules_from_text(&updated, "p/orders").unwrap(), next);
        assert_eq!(
            rules_from_text(text, "p/other").unwrap(),
            rules_from_text(&updated, "p/other").unwrap()
        );
        assert!(update_config(&updated, "p/orders", &expected, &expected).is_err());
    }

    #[test]
    fn refuses_copy_without_source_and_removes_old_child_mapping() {
        let mut rules = CarryTransfers::new();
        rules.insert(
            "self".into(),
            BTreeMap::from([(
                "name".into(),
                CarryMapping {
                    rule: FieldBehaviour::Copy,
                    source: None,
                },
            )]),
        );
        assert!(validate(&rules).is_err());
        let text = "[tables.'p/orders'.children.'items/order_id']\nname = 'description'\n";
        let expected = rules_from_text(text, "p/orders").unwrap();
        let updated = update_config(text, "p/orders", &CarryTransfers::new(), &expected).unwrap();
        assert!(rules_from_text(&updated, "p/orders").unwrap().is_empty());
    }
}
