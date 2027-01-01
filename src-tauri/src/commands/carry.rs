use crate::commands::command_error;
use crate::grpc::GrpcClient;
use crate::state::{AppState, lock_state};
use common::domain::TableRevision;
use common::carry::{self, CarryDestination, CarryRule, CarryRuleKind, CarryRules, CarryTransfer};
use common::field_type::FieldType;
use common::proto::kompress::carry_rules::{ResetMyCarryRulesRequest, SetCarryRulesRequest, SetMyCarryRulesRequest};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tauri::State;

#[derive(Serialize)]
pub struct CarryRulesResponse {
    rules: CarryRules,
    effective: Vec<CarryTransfer>,
    defaults_changed: bool,
    table_revision: TableRevision,
    can_edit_defaults: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CarryScope {
    Everyone,
    Me,
}

#[derive(Serialize)]
pub struct SavedCarryRules {
    carry: CarryRulesResponse,
    written_table_revision: Option<TableRevision>,
}

fn client(state: &AppState) -> Result<GrpcClient, String> {
    lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".into())
}

async fn read_rules(
    client: &mut GrpcClient,
    profile: String,
    table: &str,
    can_edit_defaults: bool,
) -> Result<CarryRulesResponse, String> {
    let details = client
        .get_profile_details(profile)
        .await
        .map_err(command_error)?;
    let detail = details
        .tables
        .into_iter()
        .find(|detail| detail.name == table)
        .ok_or("table not found")?;
    let rules = CarryRules::try_from(detail.carry_rules.unwrap_or_default())?;
    Ok(CarryRulesResponse {
        effective: rules.effective().to_vec(),
        defaults_changed: rules.defaults_changed(),
        rules,
        table_revision: super::design::table_revision(detail.table_revision)?,
        can_edit_defaults,
    })
}

async fn caller(state: &AppState) -> Result<(GrpcClient, bool), String> {
    let manager = state.connections.lock().await;
    let session = manager.session.as_ref().ok_or("Sign in first")?;
    let view = session.view().map_err(command_error)?;
    Ok((client(state)?, view.role == "superadmin"))
}

#[tauri::command]
pub async fn get_carry_rules(
    state: State<'_, AppState>,
    profile: String,
    table: String,
) -> Result<CarryRulesResponse, String> {
    let (mut client, can_edit_defaults) = caller(&state).await?;
    read_rules(&mut client, profile, &table, can_edit_defaults).await
}

#[tauri::command]
pub async fn save_carry_rules(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    scope: CarryScope,
    mut transfers: Vec<CarryTransfer>,
    expected_table_revision: TableRevision,
) -> Result<SavedCarryRules, String> {
    let expected_table_revision = expected_table_revision.get();
    carry::sort(&mut transfers);
    carry::validate(&transfers)?;
    let (mut client, can_edit_defaults) = caller(&state).await?;
    let transfers = transfers.iter().map(Into::into).collect();
    let written_table_revision = match scope {
        CarryScope::Everyone => {
            let saved = client
                .set_carry_rules(SetCarryRulesRequest {
                    profile_name: profile.clone(),
                    table_name: table.clone(),
                    transfers,
                    expected_table_revision,
                })
                .await
                .map_err(command_error)?;
            Some(super::design::table_revision(saved.table_revision)?)
        }
        CarryScope::Me => {
            client
                .set_my_carry_rules(SetMyCarryRulesRequest {
                    profile_name: profile.clone(),
                    table_name: table.clone(),
                    transfers,
                    expected_table_revision,
                })
                .await
                .map_err(command_error)?;
            None
        }
    };
    let carry = read_rules(&mut client, profile, &table, can_edit_defaults).await?;
    Ok(SavedCarryRules { carry, written_table_revision })
}

#[tauri::command]
pub async fn reset_my_carry_rules(
    state: State<'_, AppState>,
    profile: String,
    table: String,
) -> Result<CarryRulesResponse, String> {
    let (mut client, can_edit_defaults) = caller(&state).await?;
    client
        .reset_my_carry_rules(ResetMyCarryRulesRequest {
            profile_name: profile.clone(),
            table_name: table.clone(),
        })
        .await
        .map_err(command_error)?;
    read_rules(&mut client, profile, &table, can_edit_defaults).await
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct CarryDefaultChange {
    destination: CarryDestination,
    field: String,
    #[serde(flatten)]
    change: RuleChange,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum RuleChange {
    Added { rule: CarryRule },
    Removed { rule: CarryRule },
    Changed { from: CarryRule, to: CarryRule },
}

#[tauri::command]
pub fn carry_default_changes(rules: CarryRules) -> Vec<CarryDefaultChange> {
    let Some(mine) = rules.mine else {
        return Vec::new();
    };
    let mut fields = BTreeMap::<_, (Option<&CarryRule>, Option<&CarryRule>)>::new();
    for transfer in &mine.seen_defaults {
        for (field, rule) in &transfer.fields {
            fields.entry((&transfer.destination, field)).or_default().0 = Some(rule);
        }
    }
    for transfer in &rules.defaults {
        for (field, rule) in &transfer.fields {
            fields.entry((&transfer.destination, field)).or_default().1 = Some(rule);
        }
    }
    fields
        .into_iter()
        .filter_map(|((destination, field), (before, after))| {
            let change = match (before, after) {
                (None, Some(rule)) => RuleChange::Added { rule: rule.clone() },
                (Some(rule), None) => RuleChange::Removed { rule: rule.clone() },
                (Some(from), Some(to)) if from != to => RuleChange::Changed {
                    from: from.clone(),
                    to: to.clone(),
                },
                _ => return None,
            };
            Some(CarryDefaultChange { destination: destination.clone(), field: field.clone(), change })
        })
        .collect()
}

/// The rules each field may take, keyed like `field_types`: a field type
/// spelling per field, as the profile declares it.
#[tauri::command]
pub fn carry_rule_options(
    field_types: BTreeMap<String, String>,
) -> Result<BTreeMap<String, Vec<CarryRuleKind>>, String> {
    field_types
        .into_iter()
        .map(|(field, spelling)| {
            let field_type = FieldType::parse(&spelling).map_err(|error| error.to_string())?;
            let rules = CarryRuleKind::ALL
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
    use common::carry::MyCarryRules;

    fn transfer(destination: CarryDestination, fields: &[(&str, CarryRule)]) -> CarryTransfer {
        CarryTransfer {
            destination,
            fields: fields.iter().map(|(field, rule)| (field.to_string(), rule.clone())).collect(),
        }
    }

    #[test]
    fn default_changes_compare_by_destination_and_field() {
        let child = CarryDestination::Child { table: "Lines".into(), link_column: "Order".into() };
        let parent = CarryDestination::Parent { link_column: "Customer".into() };
        let before = CarryRule::Copy { source: "Date".into() };
        let after = CarryRule::Copy { source: "Due".into() };
        let changes = carry_default_changes(CarryRules {
            defaults: vec![
                transfer(CarryDestination::This, &[("Date", after.clone()), ("Note", CarryRule::Sticky)]),
                transfer(child.clone(), &[("Name", CarryRule::Clear)]),
            ],
            mine: Some(MyCarryRules {
                transfers: Vec::new(),
                seen_defaults: vec![
                    transfer(CarryDestination::This, &[("Date", before.clone()), ("Note", CarryRule::Sticky)]),
                    transfer(parent.clone(), &[("Name", CarryRule::Clear)]),
                ],
            }),
        });
        assert_eq!(changes, vec![
            CarryDefaultChange { destination: CarryDestination::This, field: "Date".into(), change: RuleChange::Changed { from: before, to: after } },
            CarryDefaultChange { destination: child, field: "Name".into(), change: RuleChange::Added { rule: CarryRule::Clear } },
            CarryDefaultChange { destination: parent, field: "Name".into(), change: RuleChange::Removed { rule: CarryRule::Clear } },
        ]);
    }

    #[test]
    fn default_changes_require_a_personal_set_and_a_changed_rule() {
        let defaults = vec![transfer(CarryDestination::This, &[("Date", CarryRule::Today)])];
        assert!(carry_default_changes(CarryRules { defaults: defaults.clone(), mine: None }).is_empty());
        assert!(carry_default_changes(CarryRules {
            defaults: defaults.clone(),
            mine: Some(MyCarryRules { transfers: Vec::new(), seen_defaults: defaults }),
        }).is_empty());
    }

    #[test]
    fn options_are_keyed_by_field_and_match_the_declared_type() {
        let options = carry_rule_options(BTreeMap::from([
            ("Due".into(), "date".into()),
            ("Number".into(), "text".into()),
        ]))
        .unwrap();
        assert!(options["Due"].contains(&CarryRuleKind::Today));
        assert!(!options["Due"].contains(&CarryRuleKind::Increment));
        assert!(options["Number"].contains(&CarryRuleKind::Increment));
        assert!(!options["Number"].contains(&CarryRuleKind::Today));
    }
}
