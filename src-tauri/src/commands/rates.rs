use crate::state::AppState;
use common::money::MoneyRounding;
use common::proto::kompress::ecb::{CurrencyCoverageStatus, ImportBatchStatus};
use common::proto::kompress::exchange_rates::{
    CustomRateUsageState, ListChangedRatesRequest, ListChangedRatesResponse,
    ListCustomRateUsageRequest, ListCustomRateUsageResponse, WaitingReason,
};
use common::proto::kompress::tables_data::ConversionChange;
use tauri::State;

fn conversion_response_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn stringify_ids(value: &mut serde_json::Value) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, value) in object {
                    if key == "id"
                        || key.ends_with("_id")
                        || key.ends_with("_revision")
                        || matches!(key.as_str(), "custom_rate_version" | "current_rate_version")
                    {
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
        conversion_response_json(serde_json::json!({
            "table_name": change.table_name,
            "id": change.id,
            "amount_column": change.amount_column,
            "rate_column": change.rate_column,
            "before": change.before,
            "after": change.after,
            "before_rate": change.before_rate,
            "after_rate": change.after_rate,
            "before_waiting": change.before_waiting,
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

fn custom_rate_usage_request(
    profile: String,
    rate_id: &str,
    after_table: String,
    after_id: &str,
) -> Result<ListCustomRateUsageRequest, String> {
    let positive_id = |value: &str| {
        value
            .parse::<i64>()
            .ok()
            .filter(|id| *id > 0 && id.to_string() == value)
    };
    if profile.trim().is_empty() {
        return Err("Missing profile for custom rate usage".into());
    }
    let after_record_id = if after_table.is_empty() && after_id == "0" {
        0
    } else {
        positive_id(after_id)
            .filter(|_| !after_table.trim().is_empty())
            .ok_or("Invalid custom rate usage cursor")?
    };
    Ok(ListCustomRateUsageRequest {
        profile_name: profile,
        custom_rate_record_id: positive_id(rate_id).ok_or("Invalid custom rate ID")?,
        after_table_name: after_table,
        after_record_id,
    })
}

fn custom_rate_usage_json(
    response: ListCustomRateUsageResponse,
) -> Result<serde_json::Value, String> {
    if response.current_rate_version <= 0 || (response.has_more && response.rows.is_empty()) {
        return Err("Invalid custom rate usage page".into());
    }
    for row in &response.rows {
        let state =
            CustomRateUsageState::try_from(row.state).map_err(crate::commands::command_error)?;
        if state == CustomRateUsageState::Unspecified
            || row.table_name.trim().is_empty()
            || row.record_id <= 0
            || row.row_revision <= 0
            || row.amounts.is_empty()
            || row.amounts.iter().any(|amount| {
                (amount.rate_column.trim().is_empty() && (amount.amount_column.trim().is_empty() || amount.refreshable))
                    || amount.custom_rate_version <= 0
            })
        {
            return Err("Invalid custom rate usage row".into());
        }
    }
    conversion_response_json(response)
}

fn changed_rates_request(
    profile: String,
    table: String,
    record_id: &str,
) -> Result<ListChangedRatesRequest, String> {
    let record_id = record_id
        .parse::<i64>()
        .ok()
        .filter(|id| *id > 0 && id.to_string() == record_id)
        .ok_or("Invalid record ID for changed rates")?;
    if profile.trim().is_empty() || table.trim().is_empty() {
        return Err("Missing record for changed rates".into());
    }
    Ok(ListChangedRatesRequest {
        profile_name: profile,
        table_name: table,
        record_id,
    })
}

fn changed_rates_json(response: ListChangedRatesResponse) -> Result<serde_json::Value, String> {
    for rate in &response.rates {
        let (Some(used), Some(current)) = (&rate.used, &rate.current) else {
            return Err("Invalid changed rate".into());
        };
        if rate.rate_column.trim().is_empty()
            || used.original_currency != current.original_currency
            || used.target_currency != current.target_currency
            || [used, current].into_iter().any(|quote| {
                quote.original_currency.is_empty()
                    || quote.target_currency.is_empty()
                    || quote.source_units.is_empty()
                    || quote.target_units.is_empty()
                    || quote.conversion_basis_date.is_empty()
            })
        {
            return Err("Invalid changed rate".into());
        }
    }
    conversion_response_json(response)
}

#[cfg(test)]
mod conversion_tests {
    use super::*;

    #[test]
    fn changed_rates_keep_exact_ids_and_need_both_quotes_of_one_currency_pair() {
        use common::proto::kompress::exchange_rates::{AcceptedRate, ChangedRate};

        let request = |id: &str| changed_rates_request("Books".into(), "Invoices".into(), id);
        assert_eq!(request(&i64::MAX.to_string()).unwrap().record_id, i64::MAX);
        for invalid in ["", "0", "-1", "+1", "1.5", "9223372036854775808"] {
            assert!(request(invalid).is_err());
        }
        assert!(changed_rates_request(" ".into(), "Invoices".into(), "1").is_err());
        assert!(changed_rates_request("Books".into(), "".into(), "1").is_err());

        let used = AcceptedRate {
            original_currency: "CZK".into(),
            target_currency: "EUR".into(),
            conversion_basis_date: "2026-12-21".into(),
            rate_date: "2026-12-20".into(),
            source_units: "25".into(),
            target_units: "1".into(),
            custom_rate_record_id: Some(i64::MAX),
            custom_rate_version: Some(i64::MAX - 1),
            ..Default::default()
        };
        let rate = ChangedRate {
            rate_column: "Sale".into(),
            used: Some(used.clone()),
            current: Some(AcceptedRate { source_units: "24".into(), ..used.clone() }),
            refreshable: true,
        };
        let json = |rate: ChangedRate| changed_rates_json(ListChangedRatesResponse { rates: vec![rate] });
        let page = json(rate.clone()).unwrap();
        assert_eq!(page["rates"][0]["used"]["custom_rate_record_id"], i64::MAX.to_string());
        assert_eq!(page["rates"][0]["current"]["custom_rate_version"], (i64::MAX - 1).to_string());
        assert_eq!(page["rates"][0]["current"]["source_units"], "24");
        assert_eq!(page["rates"][0]["refreshable"], true);
        assert!(json(ChangedRate { current: None, ..rate.clone() }).is_err());
        assert!(json(ChangedRate { rate_column: "".into(), ..rate.clone() }).is_err());
        let other = AcceptedRate { target_currency: "USD".into(), ..used };
        assert!(json(ChangedRate { current: Some(other), ..rate }).is_err());
    }

    #[test]
    fn custom_rate_usage_requires_a_positive_rate_and_a_complete_cursor() {
        let request = |id: &str, table: &str, after: &str| {
            custom_rate_usage_request("Books".into(), id, table.into(), after)
        };
        let first = request(&i64::MAX.to_string(), "", "0").unwrap();
        assert_eq!(first.custom_rate_record_id, i64::MAX);
        assert_eq!(first.after_record_id, 0);
        let next = request("1", "Invoices", "9007199254740993").unwrap();
        assert_eq!(next.after_table_name, "Invoices");
        assert_eq!(next.after_record_id, 9007199254740993);
        assert!(request("1", "", "2").is_err());
        assert!(request("1", " ", "2").is_err());
        for invalid in ["", "0", "-1", "1.5", "9223372036854775808"] {
            assert!(request(invalid, "", "0").is_err());
            assert!(request("1", "Invoices", invalid).is_err());
        }
    }

    #[test]
    fn custom_rate_usage_preserves_versions_and_rejects_invalid_proofs_and_states() {
        use common::proto::kompress::exchange_rates::{CustomRateUsageAmount, CustomRateUsageRow};

        let mut response = ListCustomRateUsageResponse {
            rows: vec![CustomRateUsageRow {
                table_name: "Invoices".into(),
                record_id: i64::MAX,
                row_revision: 9007199254740993,
                state: CustomRateUsageState::Editable as i32,
                amounts: vec![CustomRateUsageAmount {
                    amount_column: "Net".into(),
                    rate_column: "Totals".into(),
                    custom_rate_version: i64::MAX - 1,
                    inherit_owner_rate: false,
                    refreshable: true,
                }],
            }],
            has_more: false,
            current_rate_version: i64::MAX,
        };
        let page = custom_rate_usage_json(response.clone()).unwrap();
        assert_eq!(page["current_rate_version"], i64::MAX.to_string());
        let row = &page["rows"][0];
        assert_eq!(row["record_id"], i64::MAX.to_string());
        assert_eq!(row["row_revision"], "9007199254740993");
        assert_eq!(row["state"], 1);
        assert_eq!(
            row["amounts"][0]["custom_rate_version"],
            (i64::MAX - 1).to_string()
        );
        assert_eq!(row["amounts"][0]["refreshable"], true);
        for invalid in [CustomRateUsageState::Unspecified as i32, 99] {
            response.rows[0].state = invalid;
            assert!(custom_rate_usage_json(response.clone()).is_err());
        }
        response.rows[0].state = CustomRateUsageState::Locked as i32;
        response.rows[0].amounts[0].custom_rate_version = 0;
        assert!(custom_rate_usage_json(response).is_err());
    }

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
            || row.amount.is_none() != row.amount_column_name.is_empty()
            || row.rate_column.trim().is_empty() || row.source_currency.is_empty() || row.record_id <= 0
        {
            return Err("Invalid waiting conversion".into());
        }
        if let Some(amount) = &row.amount {
            common::iso_money::money_from_proto_in(amount, &row.source_currency)?;
        }
    }
    conversion_response_json(resp)
}

#[tauri::command]
pub async fn list_custom_rate_usage(
    state: State<'_, AppState>,
    profile: String,
    rate_id: String,
    after_table: String,
    after_id: String,
) -> Result<serde_json::Value, String> {
    let request = custom_rate_usage_request(profile, &rate_id, after_table, &after_id)?;
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .clone()
        .ok_or("not connected")?;
    let response = client
        .list_custom_rate_usage(request)
        .await
        .map_err(crate::commands::command_error)?;
    custom_rate_usage_json(response)
}

#[tauri::command]
pub async fn list_changed_rates(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    record_id: String,
) -> Result<serde_json::Value, String> {
    let request = changed_rates_request(profile, table, &record_id)?;
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .clone()
        .ok_or("not connected")?;
    let response = client
        .list_changed_rates(request)
        .await
        .map_err(crate::commands::command_error)?;
    changed_rates_json(response)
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
