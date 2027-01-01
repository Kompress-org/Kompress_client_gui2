use crate::state::AppState;
use crate::wire::{from_json, to_json};
use tauri::State;

#[tauri::command]
pub async fn get_table_validation(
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
        .get_table_validation(profile_name, table_name)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[tauri::command]
pub async fn update_field_validation(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    data_key: String,
    validation: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let field_validation: common::proto::kompress::table_validation::FieldValidation =
        from_json(validation)?;
    let resp = client
        .update_field_validation(profile_name, table_name, data_key, field_validation)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[tauri::command]
pub async fn upsert_rule(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::kompress::table_validation::UpsertValidationRuleRequest =
        from_json(payload)?;
    let resp = client
        .upsert_validation_rule(req)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[tauri::command]
pub async fn upsert_set(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::kompress::table_validation::UpsertValidationSetRequest =
        from_json(payload)?;
    let resp = client
        .upsert_validation_set(req)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[tauri::command]
pub async fn apply_set(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::kompress::table_validation::ApplyValidationSetRequest =
        from_json(payload)?;
    let resp = client
        .apply_validation_set(req)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[tauri::command]
pub async fn list_validation_rules(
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
        .list_validation_rules(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[tauri::command]
pub async fn list_validation_sets(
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
        .list_validation_sets(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    to_json(resp)
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::table_validation::{
        ListValidationRulesResponse, UpsertValidationRuleRequest, UpsertValidationSetRequest, ValidationRuleDefinition,
        ValidationSetDefinition, ValidationSetRuleItem, validation_set_rule_item::Source,
    };

    const WIDE: i64 = 9_007_199_254_740_993;

    #[test]
    fn a_saved_rule_comes_back_under_its_exact_id() {
        let rule = ValidationRuleDefinition { id: Some(WIDE), name: "VAT".into(), ..Default::default() };
        let mut page = to_json(ListValidationRulesResponse { rules: vec![rule.clone()] }).unwrap();
        assert_eq!(page["rules"][0]["id"], WIDE.to_string());
        let mut payload = to_json(UpsertValidationRuleRequest::default()).unwrap();
        payload["rule"] = page["rules"][0].take();
        let request: UpsertValidationRuleRequest = from_json(payload).unwrap();
        assert_eq!(request.rule, Some(rule));
    }

    #[test]
    fn a_set_names_its_shared_rules_by_their_exact_id() {
        let set = ValidationSetDefinition {
            name: "Invoices".into(),
            rule_items: vec![ValidationSetRuleItem { source: Some(Source::GlobalRuleId(WIDE)), ..Default::default() }],
            ..Default::default()
        };
        let mut payload = to_json(UpsertValidationSetRequest::default()).unwrap();
        payload["set"] = to_json(set.clone()).unwrap();
        assert!(payload["set"].to_string().contains(&format!("\"{WIDE}\"")));
        let request: UpsertValidationSetRequest = from_json(payload).unwrap();
        assert_eq!(request.set, Some(set));
    }

    #[test]
    fn the_set_the_page_builds_from_rule_names_is_understood() {
        let payload = |source: &str| serde_json::json!({
            "profile_name": "", "set": { "name": "Invoices", "rule_items": [{ "position": 0, "name": "VAT", "source": { source: "VAT" } }] },
        });
        let request: UpsertValidationSetRequest = from_json(payload("GlobalRuleName")).unwrap();
        assert_eq!(request.set.unwrap().rule_items[0].source, Some(Source::GlobalRuleName("VAT".into())));
        assert!(from_json::<UpsertValidationSetRequest>(payload("globalRuleName")).is_err());
    }
}
