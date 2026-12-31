use crate::state::AppState;
use common::iso_money::{money_from_proto, money_from_proto_in, money_text};
use common::proto::kompress::accounting::{self as proto, accounting_client::AccountingClient};
use serde_json::{Value, json};
use tauri::State;

fn positive(value: &str) -> Result<i64, String> {
    value
        .parse::<i64>()
        .ok()
        .filter(|id| *id > 0)
        .ok_or_else(|| "Invalid carry record id".into())
}

fn display_money(
    value: &mut Option<common::proto::kompress::common::Money>,
    currency: Option<&str>,
) -> Result<(), String> {
    if let Some(value) = value {
        let money = match currency {
            Some(currency) => money_from_proto_in(value, currency)?,
            None => money_from_proto(value)?,
        };
        value.amount = money_text(&money);
    }
    Ok(())
}

fn preview(mut response: proto::ListCarryAccountsResponse) -> Result<Value, String> {
    use proto::{CarryAccountsIssueKind as Issue, CarryAccountsSelectionStatus as Status};
    let currency = response
        .closing_account_balance
        .as_ref()
        .map(|value| value.currency.clone());
    let currency = currency.as_deref();
    let opening_currency = response
        .visible_rows
        .iter()
        .chain(response.internal_rows.iter())
        .find_map(|row| {
            row.opening_amount
                .as_ref()
                .map(|value| value.currency.clone())
        });
    let opening_currency = opening_currency.as_deref();
    display_money(&mut response.closing_account_balance, currency)?;
    display_money(&mut response.not_covered_total, currency)?;
    let balanced = response
        .closing_account_balance
        .as_ref()
        .map(money_from_proto)
        .transpose()?
        .map(|money| money.is_zero());
    for row in response
        .visible_rows
        .iter_mut()
        .chain(response.internal_rows.iter_mut())
    {
        display_money(&mut row.amount, currency)?;
        display_money(&mut row.opening_amount, opening_currency)?;
        for quantity in &mut row.foreign_quantities {
            quantity.amount = money_text(&money_from_proto(quantity)?);
        }
    }
    for account in &mut response.accounts {
        let status =
            Status::try_from(account.status).map_err(|_| "Unknown carry account status")?;
        if status == Status::Unspecified {
            return Err("Missing carry account status".into());
        }
        display_money(&mut account.balance, currency)?;
        for quantity in &mut account.foreign_quantities {
            quantity.amount = money_text(&money_from_proto(quantity)?);
        }
    }
    for issue in &mut response.issues {
        let kind = Issue::try_from(issue.kind).map_err(|_| "Unknown carry issue kind")?;
        if kind == Issue::Unspecified {
            return Err("Missing carry issue kind".into());
        }
        // Opening-account issues can use the new year's currency.
        display_money(
            &mut issue.amount,
            if kind == Issue::OpeningAccountBalance {
                opening_currency
            } else {
                currency
            },
        )?;
    }
    for root in &mut response.partial_roots {
        display_money(&mut root.closed, currency)?;
        display_money(&mut root.kept, currency)?;
    }
    if let Some(settings) = &response.settings {
        for rule in &settings.closing_rules {
            use proto::{
                CarryAccountsAccountType as Type, CarryAccountsSelectionAction as Action,
                carry_accounts_closing_rule::What,
            };
            if !matches!(
                Action::try_from(rule.action),
                Ok(Action::Include | Action::LeaveOut | Action::CarryDirect)
            ) {
                return Err("Invalid carry closing action".into());
            }
            match &rule.what {
                Some(What::AccountNumber(number)) if !number.is_empty() => (),
                Some(What::AccountType(kind))
                    if matches!(
                        Type::try_from(*kind),
                        Ok(Type::A | Type::P | Type::N | Type::V)
                    ) =>
                {
                    ()
                }
                _ => return Err("Invalid carry closing rule".into()),
            }
        }
    }
    let rules = response
        .settings
        .as_ref()
        .map(|settings| {
            settings
                .closing_rules
                .iter()
                .map(|rule| {
                    use proto::carry_accounts_closing_rule::What;
                    let label = match rule.what.as_ref().expect("validated closing rule") {
                        What::AccountNumber(number) => {
                            super::accounting::account_number_display(number.clone())?
                        }
                        What::AccountType(kind) => {
                            match proto::CarryAccountsAccountType::try_from(*kind) {
                                Ok(proto::CarryAccountsAccountType::A) => "A".into(),
                                Ok(proto::CarryAccountsAccountType::P) => "P".into(),
                                Ok(proto::CarryAccountsAccountType::N) => "N".into(),
                                Ok(proto::CarryAccountsAccountType::V) => "V".into(),
                                _ => return Err("Invalid carry account type".to_string()),
                            }
                        }
                    };
                    Ok(json!({"id": rule.id.to_string(), "label": label, "action": rule.action}))
                })
                .collect::<Result<Vec<_>, String>>()
        })
        .transpose()?
        .unwrap_or_default();
    let closing_ids: Vec<_> = response
        .closing_journal_ids
        .iter()
        .map(ToString::to_string)
        .collect();
    let opening_ids: Vec<_> = response
        .opening_journal_ids
        .iter()
        .map(ToString::to_string)
        .collect();
    let mut result = super::accounting::json_with_string_ids(response)?;
    result["closing_journal_ids"] = json!(closing_ids);
    result["opening_journal_ids"] = json!(opening_ids);
    result["balanced"] = json!(balanced);
    result["closing_rules"] = json!(rules);
    Ok(result)
}

fn record(data: std::collections::HashMap<String, String>) -> Result<Value, String> {
    let id = data.get("id").ok_or("Missing carry record id")?;
    positive(id)?;
    let revision = positive(
        data.get("row_revision")
            .ok_or("Missing carry record revision")?,
    )?;
    Ok(json!({ "id": id, "revision": revision.to_string(), "data": data }))
}

#[tauri::command]
pub async fn list_carry_accounts(
    state: State<'_, AppState>,
    target_period_id: String,
) -> Result<Value, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let id = positive(&target_period_id)?;
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        proto::ListCarryAccountsRequest {
            target_period_id: id,
        },
    )
    .map_err(super::command_error)?;
    let response = AccountingClient::new(client.channel.clone())
        .list_carry_accounts(request)
        .await
        .map_err(super::command_error)?
        .into_inner();
    let target = client
        .get_accounting_period(id)
        .await
        .map_err(super::command_error)?;
    let source = if target.previous_period_id > 0 {
        Some(
            client
                .get_accounting_period(target.previous_period_id)
                .await
                .map_err(super::command_error)?,
        )
    } else {
        None
    };
    let mut result = preview(response)?;
    result["source"] = super::accounting::json_with_string_ids(source)?;
    let mut records = serde_json::Map::new();
    for table in [
        "carry_account_settings",
        "carry_account_closing_rules",
        "carry_account_rules",
    ] {
        let count = client
            .get_table_data_count(target.profile_name.clone(), table.into())
            .await
            .map_err(super::command_error)?;
        let count = i32::try_from(count).map_err(|_| "Too many carry records")?;
        let mut rows = Vec::new();
        for position in 1..=count {
            let row = client
                .get_table_data_by_position(target.profile_name.clone(), table.into(), position)
                .await
                .map_err(super::command_error)?;
            rows.push(record(row.data)?);
        }
        records.insert(table.into(), json!(rows));
    }
    result["records"] = Value::Object(records);
    Ok(result)
}

#[tauri::command]
pub async fn copy_carry_accounts_closing_rules(
    state: State<'_, AppState>,
    target_period_id: String,
) -> Result<(), String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let target_period_id = positive(&target_period_id)?;
    super::accounting::check_period_profile(&state, &mut client, target_period_id).await?;
    let request = kompress_app::transport::authenticated_request(
        client.auth_token.as_deref(),
        proto::CopyCarryAccountsClosingRulesRequest { target_period_id },
    )
    .map_err(super::command_error)?;
    AccountingClient::new(client.channel)
        .copy_carry_accounts_closing_rules(request)
        .await
        .map_err(super::command_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn money(amount: &str, currency: &str) -> Option<common::proto::kompress::common::Money> {
        Some(common::proto::kompress::common::Money {
            amount: amount.into(),
            currency: currency.into(),
        })
    }
    #[test]
    fn carry_accounts_preview_pads_without_rounding_and_preserves_ids() {
        let result = preview(proto::ListCarryAccountsResponse {
            closing_account_balance: money("0", "EUR"),
            not_covered_total: money("10.505", "EUR"),
            accounts: vec![proto::CarryAccountsSelection {
                account: "311".into(),
                balance: money("10.5", "EUR"),
                status: 3,
                deciding_rule_id: 9007199254740993,
                ..Default::default()
            }],
            closing_journal_ids: vec![9007199254740993],
            ..Default::default()
        })
        .unwrap();
        assert_eq!(result["balanced"], true);
        assert_eq!(result["closing_account_balance"]["amount"], "0.00");
        assert_eq!(result["accounts"][0]["balance"]["amount"], "10.50");
        assert_eq!(result["not_covered_total"]["amount"], "10.505");
        assert_eq!(
            result["accounts"][0]["deciding_rule_id"],
            "9007199254740993"
        );
        assert_eq!(result["closing_journal_ids"][0], "9007199254740993");
    }
    #[test]
    fn carry_accounts_preview_rejects_unknown_states_and_currency_mismatch() {
        let mut response = proto::ListCarryAccountsResponse {
            closing_account_balance: money("1", "EUR"),
            accounts: vec![proto::CarryAccountsSelection {
                status: 99,
                ..Default::default()
            }],
            ..Default::default()
        };
        assert!(preview(response.clone()).is_err());
        response.accounts[0].status = 1;
        response.accounts[0].balance = money("1", "USD");
        assert!(preview(response).is_err());
    }
    #[test]
    fn carry_accounts_preview_maps_rules_and_rejects_unknown_issue_kinds() {
        let mut response = proto::ListCarryAccountsResponse {
            settings: Some(proto::CarryAccountsSettings {
                closing_rules: vec![proto::CarryAccountsClosingRule {
                    id: 42,
                    what: Some(proto::carry_accounts_closing_rule::What::AccountType(
                        proto::CarryAccountsAccountType::P as i32,
                    )),
                    action: proto::CarryAccountsSelectionAction::LeaveOut as i32,
                }],
                ..Default::default()
            }),
            ..Default::default()
        };
        let result = preview(response.clone()).unwrap();
        assert_eq!(
            result["closing_rules"][0],
            json!({"id": "42", "label": "P", "action": 2})
        );
        response.issues.push(proto::CarryAccountsIssue {
            kind: 99,
            ..Default::default()
        });
        assert!(preview(response).is_err());
    }

    #[test]
    fn carry_accounts_preview_rejects_mixed_opening_currencies() {
        let response = proto::ListCarryAccountsResponse {
            visible_rows: vec![
                proto::CarryAccountsRow {
                    opening_amount: money("1", "EUR"),
                    ..Default::default()
                },
                proto::CarryAccountsRow {
                    opening_amount: money("1", "USD"),
                    ..Default::default()
                },
            ],
            ..Default::default()
        };
        assert!(preview(response).is_err());
    }

    #[test]
    fn carry_accounts_record_requires_positive_revision() {
        assert!(
            record(std::collections::HashMap::from([
                ("id".into(), "1".into()),
                ("row_revision".into(), "0".into())
            ]))
            .is_err()
        );
    }
}
