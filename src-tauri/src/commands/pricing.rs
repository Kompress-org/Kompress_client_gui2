use common::proto::kompress::common::CurrencyConversionOptions;
use common::proto::kompress::pricing::{self as api, pricing_client::PricingClient};
use serde::Deserialize;
use tauri::State;

use crate::commands::command_error;
use crate::state::AppState;

fn positive_id(value: &str) -> Result<i64, String> {
    value
        .parse::<i64>()
        .ok()
        .filter(|id| *id > 0)
        .ok_or_else(|| "Pricing identifiers and revisions must be positive integer strings".into())
}

fn choice_kind<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<api::PricingChoiceKind, D::Error> {
    match api::PricingChoiceKind::try_from(i32::deserialize(deserializer)?) {
        Ok(
            kind @ (api::PricingChoiceKind::Suggestion
            | api::PricingChoiceKind::Manual
            | api::PricingChoiceKind::Keep),
        ) => Ok(kind),
        _ => Err(serde::de::Error::custom("Unknown pricing choice")),
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ChoiceInput {
    binding_id: String,
    #[serde(deserialize_with = "choice_kind")]
    kind: api::PricingChoiceKind,
    fingerprint: String,
    reason: String,
    conversion_options: Option<CurrencyConversionOptions>,
}

pub(super) fn choices(input: Vec<ChoiceInput>) -> Result<Vec<api::PricingChoice>, String> {
    let mut seen = std::collections::HashSet::new();
    if input.len() > 128 {
        return Err("Too many pricing choices".into());
    }
    input
        .into_iter()
        .map(|input| {
            let binding_id = positive_id(&input.binding_id)?;
            if !seen.insert(binding_id) {
                return Err("Choose once for each price field".into());
            }
            if (!input.fingerprint.is_empty()
                && (input.fingerprint.len() != 64
                    || !input
                        .fingerprint
                        .bytes()
                        .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))))
                || (input.kind == api::PricingChoiceKind::Suggestion
                    && (input.fingerprint.is_empty() || !input.reason.is_empty()))
            {
                return Err("Invalid pricing preview selection".into());
            }
            Ok(api::PricingChoice {
                binding_id,
                kind: input.kind as i32,
                fingerprint: input.fingerprint,
                reason: input.reason,
                conversion_options: input.conversion_options,
            })
        })
        .collect()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ConversionInput {
    binding_id: String,
    options: Option<CurrencyConversionOptions>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateTablesInput {
    profile_name: String,
    entry_table_name: String,
    item_table_id: String,
    customer_table_id: Option<String>,
    currency: String,
    assignment_table_name: Option<String>,
}

fn response_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn stringify_ids(value: &mut serde_json::Value) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, value) in object {
                    if key == "missing_column_ids" {
                        if let Some(ids) = value.as_array_mut() {
                            for id in ids {
                                if let Some(number) = id.as_i64() {
                                    *id = number.to_string().into();
                                }
                            }
                        }
                    } else if key == "id"
                        || key == "revision"
                        || key.ends_with("_id")
                        || key.ends_with("_revision")
                    {
                        if let Some(number) = value.as_i64() {
                            *value = number.to_string().into();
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
    let mut value = serde_json::to_value(response).map_err(command_error)?;
    stringify_ids(&mut value);
    Ok(value)
}

fn client(state: &AppState) -> Result<crate::grpc::GrpcClient, String> {
    crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".into())
}

#[tauri::command]
pub async fn get_pricing_catalog(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let mut client = client(&state)?;
    let details = client
        .get_profile_details(profile_name)
        .await
        .map_err(command_error)?;
    let tables: Vec<_> = details
        .tables
        .into_iter()
        .map(|table| {
            let columns: Vec<_> = table.columns.iter().filter_map(|column| {
            let behavior = table.column_behaviors.get(&column.name)?;
            if behavior.column_id <= 0 { return None; }
            Some(serde_json::json!({ "id": behavior.column_id.to_string(), "name": column.name,
                "logical_type": column.field_type, "currency": column.currency }))
        }).collect();
            serde_json::json!({ "id": table.id.to_string(), "profile_name": table.profile_name,
            "table_name": table.name, "global": table.global, "columns": columns })
        })
        .collect();
    Ok(serde_json::json!({ "tables": tables }))
}

#[tauri::command]
pub async fn get_pricing_setup(
    state: State<'_, AppState>,
    profile_name: String,
    sale_table_name: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = client(&state)?;
    let mut pricing = PricingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        api::GetPricingSetupRequest {
            profile_name,
            sale_table_name,
        },
    )
    .map_err(command_error)?;
    response_json(
        pricing
            .get_pricing_setup(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn create_pricing_tables(
    state: State<'_, AppState>,
    payload: CreateTablesInput,
) -> Result<serde_json::Value, String> {
    let client = client(&state)?;
    let mut pricing = PricingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        api::CreatePricingTablesRequest {
            profile_name: payload.profile_name,
            entry_table_name: payload.entry_table_name,
            item_table_id: positive_id(&payload.item_table_id)?,
            customer_table_id: payload
                .customer_table_id
                .as_deref()
                .map(positive_id)
                .transpose()?,
            currency: payload.currency,
            assignment_table_name: payload.assignment_table_name,
        },
    )
    .map_err(command_error)?;
    let response = pricing
        .create_pricing_tables(request)
        .await
        .map_err(command_error)?;
    state.table_structures.clear();
    response_json(response.into_inner())
}

#[tauri::command]
pub async fn preview_pricing(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    data: serde_json::Value,
    record_id: Option<String>,
    expected_revision: Option<String>,
    conversions: Vec<ConversionInput>,
) -> Result<serde_json::Value, String> {
    let mut client = client(&state)?;
    let (data, accepted_links) = super::record::prepare_record_values(&state, &mut client, &profile_name, &table_name, data)
        .await?.into_preview();
    let conversions = conversions
        .into_iter()
        .map(|input| {
            Ok(api::BindingConversion {
                binding_id: positive_id(&input.binding_id)?,
                options: input.options,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    let mut pricing = PricingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        api::PreviewPricingRequest {
            profile_name,
            table_name,
            data,
            record_id: record_id.as_deref().map(positive_id).transpose()?,
            expected_revision: expected_revision.as_deref().map(positive_id).transpose()?,
            conversions,
            accepted_links,
        },
    )
    .map_err(command_error)?;
    response_json(
        pricing
            .preview_pricing(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn get_pricing_history(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    record_id: String,
    before_decision_id: Option<String>,
    limit: i32,
    through_revision: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = client(&state)?;
    let mut pricing = PricingClient::new(client.channel.clone());
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        api::GetPricingHistoryRequest {
            profile_name,
            table_name,
            record_id: positive_id(&record_id)?,
            before_decision_id: before_decision_id.as_deref().map(positive_id).transpose()?,
            limit,
            through_revision: through_revision
                .as_deref()
                .map(positive_id)
                .transpose()?
                .unwrap_or(0),
        },
    )
    .map_err(command_error)?;
    response_json(
        pricing
            .get_pricing_history(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pricing_ids_and_exact_money_cross_the_browser_boundary_without_number_loss() {
        let response = response_json(api::PreviewPricingResponse {
            prices: vec![api::PricePreview {
                binding_id: i64::MAX,
                outcome: api::PricingOutcome::Suggested as i32,
                missing_column_ids: vec![9007199254740993],
                fingerprint: "a".repeat(64),
                suggested_price: Some(common::proto::kompress::common::Money {
                    amount: "123456789012345678.123456789".into(),
                    currency: "KWD".into(),
                }),
                rule: Some(api::RuleExplanation {
                    list_revision: i64::MAX,
                    ..Default::default()
                }),
                ..Default::default()
            }],
        })
        .unwrap();
        let preview = &response["prices"][0];
        assert_eq!(preview["binding_id"], i64::MAX.to_string());
        assert_eq!(preview["missing_column_ids"][0], "9007199254740993");
        assert_eq!(preview["rule"]["list_revision"], i64::MAX.to_string());
        assert_eq!(preview["outcome"], 1);
        assert_eq!(
            preview["suggested_price"]["amount"],
            "123456789012345678.123456789"
        );
    }

    #[test]
    fn pricing_choices_parse_typed_operations_and_reject_ambiguous_input() {
        let input = serde_json::json!({ "binding_id": i64::MAX.to_string(), "kind": 2,
            "fingerprint": "", "reason": "Negotiated", "conversion_options": null });
        let parsed = choices(vec![serde_json::from_value(input.clone()).unwrap()]).unwrap();
        assert_eq!(parsed[0].binding_id, i64::MAX);
        assert_eq!(parsed[0].kind, api::PricingChoiceKind::Manual as i32);
        for kind in [0, -1, 4] {
            let mut invalid = input.clone();
            invalid["kind"] = kind.into();
            assert!(serde_json::from_value::<ChoiceInput>(invalid).is_err());
        }
        let mut unsafe_number = input.clone();
        unsafe_number["binding_id"] = 9007199254740993_i64.into();
        assert!(serde_json::from_value::<ChoiceInput>(unsafe_number).is_err());
        assert!(
            choices(vec![
                serde_json::from_value(input.clone()).unwrap(),
                serde_json::from_value(input).unwrap()
            ])
            .is_err()
        );
        for id in ["0", "-1", "9223372036854775808"] {
            assert!(positive_id(id).is_err());
        }
    }
}
