use crate::state::AppState;
use crate::wire::{Wire, from_json};
use common::money::MoneyRounding;
use common::proto::kompress::ecb::{CurrencyCoverageStatus, ImportBatchStatus};
use common::proto::kompress::exchange_rates::{self as api, ListConversionEvidenceRequest};
use tauri::State;

fn evidence_request(payload: serde_json::Value) -> Result<ListConversionEvidenceRequest, String> {
    let request: ListConversionEvidenceRequest = from_json(payload)?;
    if request.record_id <= 0 || request.before_evidence_id.is_some_and(|id| id <= 0) {
        return Err("A record and the evidence before it are named by positive IDs".into());
    }
    Ok(request)
}

#[cfg(test)]
mod conversion_tests {
    use super::*;
    use crate::wire::to_json;

    #[test]
    fn conversion_evidence_ids_round_trip_without_javascript_number_loss() {
        use common::proto::kompress::exchange_rates::{ConversionEvidence, ListConversionEvidenceResponse};
        let payload = |record_id: serde_json::Value, before: serde_json::Value| {
            let mut json = to_json(ListConversionEvidenceRequest::default()).unwrap();
            json["record_id"] = record_id;
            json["before_evidence_id"] = before;
            json
        };
        let request = evidence_request(payload(i64::MAX.to_string().into(), "9007199254740993".into())).unwrap();
        assert_eq!((request.record_id, request.before_evidence_id), (i64::MAX, Some(9_007_199_254_740_993)));
        assert_eq!(evidence_request(payload("1".into(), serde_json::Value::Null)).unwrap().before_evidence_id, None);
        for invalid in [serde_json::json!(1), serde_json::json!("0"), serde_json::json!("9223372036854775808")] {
            assert!(evidence_request(payload(invalid.clone(), serde_json::Value::Null)).is_err());
            assert!(evidence_request(payload("1".into(), invalid)).is_err());
        }

        let raw_evidence = r#"{"observation_id":9223372036854775807}"#;
        let response = to_json(ListConversionEvidenceResponse {
            evidence: vec![ConversionEvidence {
                evidence_id: i64::MAX,
                record_revision: 9_007_199_254_740_993,
                custom_rate_revision: Some(i64::MAX),
                provider_evidence_json: raw_evidence.into(),
                ..Default::default()
            }],
            ..Default::default()
        }).unwrap();
        let evidence = &response["evidence"][0];
        assert_eq!(evidence["evidence_id"], i64::MAX.to_string());
        assert_eq!(evidence["record_revision"], "9007199254740993");
        assert_eq!(evidence["custom_rate_revision"], i64::MAX.to_string());
        // Saved JSON is text for the page and keeps its own numbers.
        assert_eq!(evidence["provider_evidence_json"], raw_evidence);
    }
}

#[tauri::command]
pub async fn get_profile_rate_settings(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<Wire<api::ProfileExchangeRateSettings>, String> {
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
    Ok(Wire(resp))
}

#[tauri::command]
pub async fn get_ecb_status(
    state: State<'_, AppState>,
    batch_limit: i32,
) -> Result<Wire<common::proto::kompress::ecb::GetEcbPipelineStatusResponse>, String> {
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
    Ok(Wire(resp))
}

#[tauri::command]
pub async fn list_rate_sources(state: State<'_, AppState>) -> Result<Wire<api::ListRateSourcesResponse>, String> {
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
    Ok(Wire(resp))
}

#[tauri::command]
pub async fn preview_conversion(
    state: State<'_, AppState>,
    payload: Wire<api::PreviewDirectConversionRequest>,
) -> Result<Wire<api::PreviewDirectConversionResponse>, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = payload.0;
    let resp = client
        .preview_direct_conversion(req)
        .await
        .map_err(crate::commands::command_error)?;
    MoneyRounding::try_from(resp.rounding_method).map_err(crate::commands::command_error)?;
    Ok(Wire(resp))
}

#[tauri::command]
pub async fn list_evidence(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<Wire<api::ListConversionEvidenceResponse>, String> {
    let req = evidence_request(payload)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .list_conversion_evidence(req)
        .await
        .map_err(crate::commands::command_error)?;
    for evidence in &resp.evidence {
        MoneyRounding::try_from(evidence.rounding_method)
            .map_err(crate::commands::command_error)?;
    }
    Ok(Wire(resp))
}
