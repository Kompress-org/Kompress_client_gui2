use crate::commands::command_error;
use crate::grpc::GrpcClient;
use crate::state::{AppState, lock_state};
use common::carry::{self, CarryRuleKind, CarryTransfer};
use common::field_type::FieldType;
use common::proto::komp_ac::carry_rules::SetCarryRulesRequest;
use serde::Serialize;
use std::collections::BTreeMap;
use tauri::State;

#[derive(Serialize)]
pub struct CarryRules {
    transfers: Vec<CarryTransfer>,
    row_version: i64,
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
) -> Result<CarryRules, String> {
    let details = client
        .get_profile_details(profile)
        .await
        .map_err(command_error)?;
    let detail = details
        .tables
        .into_iter()
        .find(|detail| detail.name == table)
        .ok_or("table not found")?;
    let transfers = detail
        .carry_rules
        .into_iter()
        .map(CarryTransfer::try_from)
        .collect::<Result<_, _>>()?;
    Ok(CarryRules {
        transfers,
        row_version: detail.row_version,
    })
}

#[tauri::command]
pub async fn get_carry_rules(
    state: State<'_, AppState>,
    profile: String,
    table: String,
) -> Result<CarryRules, String> {
    let mut client = client(&state)?;
    read_rules(&mut client, profile, &table).await
}

#[tauri::command]
pub async fn save_carry_rules(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    mut transfers: Vec<CarryTransfer>,
    expected_row_version: i64,
) -> Result<CarryRules, String> {
    carry::sort(&mut transfers);
    carry::validate(&transfers)?;
    let mut client = client(&state)?;
    let saved = client
        .set_carry_rules(SetCarryRulesRequest {
            profile_name: profile.clone(),
            table_name: table.clone(),
            transfers: transfers.iter().map(Into::into).collect(),
            expected_row_version,
        })
        .await
        .map_err(command_error)?;
    // Keep the revision of the write if the follow-up read fails or sees another edit.
    match read_rules(&mut client, profile, &table).await {
        Ok(fresh) if fresh.row_version == saved.row_version => Ok(fresh),
        _ => Ok(CarryRules {
            transfers,
            row_version: saved.row_version,
        }),
    }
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
