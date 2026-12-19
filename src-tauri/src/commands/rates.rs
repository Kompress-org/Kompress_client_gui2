use crate::state::AppState;
use common::money::MoneyRounding;
use common::proto::kompress::ecb::{CurrencyCoverageStatus, ImportBatchStatus};
use common::proto::kompress::exchange_rates::WaitingReason;
use common::proto::kompress::tables_data::ConversionChange;
use tauri::State;

fn conversion_response_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn stringify_ids(value: &mut serde_json::Value) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, value) in object {
                    if key == "id" || key.ends_with("_id") || key.ends_with("_revision") || key == "custom_rate_version" {
                        if let Some(number) = value.as_i64() {
                            *value = serde_json::Value::String(number.to_string());
                        } else {
                            stringify_ids(value);
                        }
                    } else {
                        stringify_ids(value);
                    }
                }
            }
            serde_json::Value::Array(values) => values.iter_mut().for_each(stringify_ids),
            _ => {}
        }
    }
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    stringify_ids(&mut value);
    Ok(value)
}

pub(super) fn conversion_changes_json(changes: &[ConversionChange]) -> Result<Vec<serde_json::Value>, String> {
    changes.iter().map(|change| {
        for evidence in change.before.iter().chain(&change.after) {
            MoneyRounding::try_from(evidence.rounding_method).map_err(crate::commands::command_error)?;
        }
        Ok(serde_json::json!({
            "table_name": change.table_name,
            "id": change.id.to_string(),
            "amount_column": change.amount_column,
            "rate_group": change.rate_group,
            "before": conversion_response_json(&change.before)?,
            "after": conversion_response_json(&change.after)?,
            "waiting": change.waiting,
        }))
    }).collect()
}

fn parse_evidence_id(
    payload: &mut serde_json::Value,
    field: &str,
    optional: bool,
) -> Result<(), String> {
    let value = payload.get(field);
    if optional && value.is_none_or(serde_json::Value::is_null) {
        return Ok(());
    }
    let id = value
        .and_then(serde_json::Value::as_str)
        .and_then(|value| value.parse::<i64>().ok())
        .filter(|id| *id > 0)
        .ok_or_else(|| format!("{field} must be a positive integer string"))?;
    payload[field] = id.into();
    Ok(())
}

#[cfg(test)]
mod conversion_tests {
    use super::*;

    #[test]
    fn conversion_evidence_ids_round_trip_without_javascript_number_loss() {
        let mut payload = serde_json::json!({ "record_id": i64::MAX.to_string(), "evidence_id": "9007199254740993" });
        parse_evidence_id(&mut payload, "record_id", false).unwrap();
        parse_evidence_id(&mut payload, "before_evidence_id", true).unwrap();
        parse_evidence_id(&mut payload, "evidence_id", true).unwrap();
        assert_eq!(payload["record_id"].as_i64(), Some(i64::MAX));
        assert_eq!(payload["evidence_id"].as_i64(), Some(9007199254740993));
        let raw_evidence = r#"{"observation_id":9223372036854775807}"#;
        let response = conversion_response_json(serde_json::json!({ "evidence": [{
      "evidence_id": i64::MAX, "row_revision": 9007199254740993_i64, "custom_rate_version": i64::MAX,
      "module_id": "exchange_rates", "provider_evidence_json": raw_evidence,
    }] }))
        .unwrap();
        assert_eq!(response["evidence"][0]["evidence_id"], i64::MAX.to_string());
        assert_eq!(response["evidence"][0]["custom_rate_version"], i64::MAX.to_string());
        assert_eq!(response["evidence"][0]["row_revision"], "9007199254740993");
        assert_eq!(
            response["evidence"][0]["provider_evidence_json"],
            raw_evidence
        );
        for invalid in [
            serde_json::json!(1),
            serde_json::json!("0"),
            serde_json::json!("9223372036854775808"),
        ] {
            assert!(
                parse_evidence_id(
                    &mut serde_json::json!({ "record_id": invalid }),
                    "record_id",
                    false
                )
                .is_err()
            );
        }
    }
}

#[tauri::command]
pub async fn get_profile_rate_settings(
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
        .get_profile_exchange_rate_settings(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_ecb_status(
    state: State<'_, AppState>,
    batch_limit: i32,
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
        .get_ecb_pipeline_status(batch_limit)
        .await
        .map_err(crate::commands::command_error)?;
    for batch in &resp.batches {
        match ImportBatchStatus::try_from(batch.status) {
            Ok(
                ImportBatchStatus::Running
                | ImportBatchStatus::Succeeded
                | ImportBatchStatus::Failed,
            ) => {}
            _ => return Err(format!("Invalid import batch status: {}", batch.status)),
        }
    }
    for coverage in &resp.currency_coverage {
        match CurrencyCoverageStatus::try_from(coverage.status) {
            Ok(CurrencyCoverageStatus::Pending | CurrencyCoverageStatus::Complete) => {}
            _ => {
                return Err(format!(
                    "Invalid currency coverage status: {}",
                    coverage.status
                ));
            }
        }
    }
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_rate_sources(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .list_rate_sources()
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn preview_conversion(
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
    let req: common::proto::kompress::exchange_rates::PreviewDirectConversionRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .preview_direct_conversion(req)
        .await
        .map_err(crate::commands::command_error)?;
    MoneyRounding::try_from(resp.rounding_method).map_err(crate::commands::command_error)?;
    conversion_response_json(resp)
}

#[tauri::command]
pub async fn list_waiting_conversions(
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
        .list_waiting_conversions(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    for row in &resp.rows {
        if WaitingReason::try_from(row.reason).map_err(crate::commands::command_error)?
            == WaitingReason::Unspecified
            || row.amount.is_none() || row.record_id <= 0
        {
            return Err("Invalid waiting conversion".into());
        }
    }
    conversion_response_json(resp)
}

#[tauri::command]
pub async fn list_evidence(
    state: State<'_, AppState>,
    mut payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    parse_evidence_id(&mut payload, "record_id", false)?;
    parse_evidence_id(&mut payload, "before_evidence_id", true)?;
    parse_evidence_id(&mut payload, "evidence_id", true)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::kompress::exchange_rates::ListConversionEvidenceRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .list_conversion_evidence(req)
        .await
        .map_err(crate::commands::command_error)?;
    for evidence in &resp.evidence {
        MoneyRounding::try_from(evidence.rounding_method)
            .map_err(crate::commands::command_error)?;
    }
    conversion_response_json(resp)
}
