use crate::state::AppState;
use common::money::MoneyRounding;
use common::proto::komp_ac::ecb::{CurrencyCoverageStatus, ImportBatchStatus};
use tauri::State;

fn conversion_response_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn stringify_ids(value: &mut serde_json::Value) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, value) in object {
                    if (key.ends_with("_id") || key.ends_with("_revision")) && value.is_i64() {
                        *value = serde_json::Value::String(value.as_i64().unwrap().to_string());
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
        let mut payload = serde_json::json!({ "record_id": i64::MAX.to_string(), "before_evidence_id": "9007199254740993" });
        parse_evidence_id(&mut payload, "record_id", false).unwrap();
        parse_evidence_id(&mut payload, "before_evidence_id", true).unwrap();
        assert_eq!(payload["record_id"].as_i64(), Some(i64::MAX));
        let raw_evidence = r#"{"observation_id":9223372036854775807}"#;
        let response = conversion_response_json(serde_json::json!({ "evidence": [{
      "evidence_id": i64::MAX, "row_revision": 9007199254740993_i64,
      "module_id": "exchange_rates", "provider_evidence_json": raw_evidence,
    }] }))
        .unwrap();
        assert_eq!(response["evidence"][0]["evidence_id"], i64::MAX.to_string());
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
        let g = state.grpc.lock().unwrap();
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
pub async fn add_currency_source(
    state: State<'_, AppState>,
    profile_name: String,
    currency: String,
    source_id: String,
    make_default: bool,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = state.grpc.lock().unwrap();
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .add_profile_currency_source(profile_name, currency, source_id, make_default)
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
        let g = state.grpc.lock().unwrap();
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
        let g = state.grpc.lock().unwrap();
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
        let g = state.grpc.lock().unwrap();
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::komp_ac::exchange_rates::PreviewDirectConversionRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .preview_direct_conversion(req)
        .await
        .map_err(crate::commands::command_error)?;
    MoneyRounding::try_from(resp.rounding_method).map_err(crate::commands::command_error)?;
    conversion_response_json(resp)
}

#[tauri::command]
pub async fn list_evidence(
    state: State<'_, AppState>,
    mut payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    parse_evidence_id(&mut payload, "record_id", false)?;
    parse_evidence_id(&mut payload, "before_evidence_id", true)?;
    let (channel, token) = {
        let g = state.grpc.lock().unwrap();
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::komp_ac::exchange_rates::ListConversionEvidenceRequest =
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
