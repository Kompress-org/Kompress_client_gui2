use crate::state::AppState;
use common::proto::kompress::accounting::{
    ConfigureAccountingPeriodRequest, ListUnbalancedJournalsRequest,
};
use tauri::State;

fn positive_id(value: &str, name: &str) -> Result<i64, String> {
    let id = value
        .parse::<i64>()
        .map_err(|_| format!("invalid {name}"))?;
    if id <= 0 {
        return Err(format!("invalid {name}"));
    }
    Ok(id)
}

fn client(state: &State<'_, AppState>) -> Result<crate::grpc::GrpcClient, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    Ok(client)
}

pub(crate) fn json_with_string_ids<T: serde::Serialize>(
    response: T,
) -> Result<serde_json::Value, String> {
    json_with_extra_string_ids(response, &[])
}

pub(crate) fn json_with_extra_string_ids<T: serde::Serialize>(
    response: T,
    extra: &[&str],
) -> Result<serde_json::Value, String> {
    fn visit(value: &mut serde_json::Value, extra: &[&str]) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, item) in object {
                    if key == "id" || key.ends_with("_id") || extra.contains(&key.as_str()) {
                        if let Some(id) = item.as_i64() {
                            *item = serde_json::Value::String(id.to_string());
                            continue;
                        }
                    }
                    visit(item, extra);
                }
            }
            serde_json::Value::Array(items) => items.iter_mut().for_each(|item| visit(item, extra)),
            _ => {}
        }
    }
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    visit(&mut value, extra);
    Ok(value)
}

#[tauri::command]
pub async fn get_journal(
    state: State<'_, AppState>,
    profile_name: String,
    journal_id: String,
) -> Result<serde_json::Value, String> {
    let journal_id = positive_id(&journal_id, "journal id")?;
    let mut client = client(&state)?;
    let response = client
        .get_journal(profile_name, journal_id)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn get_accounting_period(
    state: State<'_, AppState>,
    period_id: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .get_accounting_period(positive_id(&period_id, "period id")?)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn close_journal(
    state: State<'_, AppState>,
    profile_name: String,
    journal_id: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .close_journal(profile_name, positive_id(&journal_id, "journal id")?)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn reopen_journal(
    state: State<'_, AppState>,
    profile_name: String,
    journal_id: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .reopen_journal(profile_name, positive_id(&journal_id, "journal id")?)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn resolve_conversion_evidence_target(
    state: State<'_, AppState>,
    profile_name: String,
    table_definition_id: String,
    evidence_id: String,
) -> Result<serde_json::Value, String> {
    let table_definition_id = positive_id(&table_definition_id, "conversion table id")?;
    let evidence_id = positive_id(&evidence_id, "conversion evidence id")?;
    let catalog = client(&state)?
        .get_table_catalog(Some(profile_name))
        .await
        .map_err(crate::commands::command_error)?;
    let table = catalog
        .tables
        .into_iter()
        .find(|table| table.id == table_definition_id)
        .ok_or("Conversion evidence table is not available in this profile")?;
    Ok(
        serde_json::json!({ "profile_name": table.profile_name, "table_name": table.name, "record_id": evidence_id.to_string() }),
    )
}

#[tauri::command]
pub async fn get_accounting_status(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .get_accounting_status(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_unbalanced_journals(
    state: State<'_, AppState>,
    profile_name: String,
    page_size: i32,
    page_token: String,
    currency: String,
) -> Result<serde_json::Value, String> {
    let request = ListUnbalancedJournalsRequest {
        profile_name,
        page_size,
        page_token,
        currency,
    };
    let response = client(&state)?
        .list_unbalanced_journals(request)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn configure_accounting_period(
    state: State<'_, AppState>,
    profile_name: String,
    period_start: String,
    previous_period_id: Option<String>,
    period_type: i32,
    period_end: String,
) -> Result<serde_json::Value, String> {
    let previous_period_id = previous_period_id
        .as_deref()
        .map(|id| positive_id(id, "previous period id"))
        .transpose()?;
    let request = ConfigureAccountingPeriodRequest {
        profile_name,
        period_start,
        previous_period_id,
        period_type,
        period_end,
    };
    let response = client(&state)?
        .configure_accounting_period(request)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn close_accounting_period(
    state: State<'_, AppState>,
    period_id: String,
    revaluation_preview: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .close_accounting_period(positive_id(&period_id, "period id")?, revaluation_preview)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn reopen_accounting_period(
    state: State<'_, AppState>,
    period_id: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .reopen_accounting_period(positive_id(&period_id, "period id")?)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn approve_profile(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .approve_profile(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn get_profile_approval(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .get_profile_approval(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_accounting_periods(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .list_accounting_periods(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

/// The date (`YYYY-MM-DD`) a date field's `value` means when it is only a day
/// and month (`0101`): the one such date in the profile's accounting period.
/// `None` for any other value, and when the profile has no accounting period
/// this user can read, so the date is typed in full. The error is the hint to show.
#[tauri::command]
pub async fn short_date(
    state: State<'_, AppState>,
    profile_name: String,
    value: String,
) -> Result<Option<String>, String> {
    use kompress_app::short_date::ShortDateOrder;
    if !kompress_app::short_date::is_short_date(&value) {
        return Ok(None);
    }
    let Ok(Some(year)) = accounting_year(&state, profile_name).await else {
        return Ok(None);
    };
    let order = match super::settings::load_date_order()? {
        super::settings::DateOrder::DayMonthYear => ShortDateOrder::DayMonth,
        super::settings::DateOrder::YearMonthDay => ShortDateOrder::MonthDay,
    };
    match year.complete(&value, order) {
        Some(Ok(date)) => Ok(Some(date.to_string())),
        Some(Err(hint)) => Err(hint.to_string()),
        None => Ok(None),
    }
}

/// The profile's one accounting period, or `None` when it has none, several,
/// or this user cannot read them. Connection, authentication and server errors
/// are returned, so connection recovery still sees them.
async fn accounting_year(
    state: &State<'_, AppState>,
    profile_name: String,
) -> Result<Option<kompress_app::short_date::AccountingYear>, String> {
    let response = match client(state)?.list_accounting_periods(profile_name).await {
        Ok(response) => response,
        Err(error) if no_readable_period(&error) => return Ok(None),
        Err(error) => return Err(crate::commands::command_error(error)),
    };
    let [period] = response.periods.as_slice() else {
        return Ok(None);
    };
    let (Ok(start), Ok(end)) = (period.period_start.parse(), period.period_end.parse()) else {
        return Ok(None);
    };
    Ok(kompress_app::short_date::AccountingYear::new(start, end))
}

/// Whether listing the periods failed only because the profile has no accounting
/// this user can read, which is not an error for a soft check.
fn no_readable_period(error: &anyhow::Error) -> bool {
    use tonic::Code;
    error
        .chain()
        .find_map(|cause| cause.downcast_ref::<tonic::Status>())
        .is_some_and(|status| {
            matches!(
                status.code(),
                Code::PermissionDenied | Code::NotFound | Code::Unimplemented | Code::FailedPrecondition
            )
        })
}

/// The dates a form is about to save that fall outside the accounting period.
#[derive(serde::Serialize)]
pub struct DatesOutsidePeriod {
    period_start: String,
    period_end: String,
    /// Positions in the `dates` that were asked about.
    outside: Vec<usize>,
}

/// Which of `dates` (`YYYY-MM-DD`) are outside the profile's accounting period,
/// so the form can ask before it saves them. Such a date is still allowed.
/// `None` when every date is inside, or when the profile has no accounting
/// period this user can read.
#[tauri::command]
pub async fn dates_outside_accounting_period(
    state: State<'_, AppState>,
    profile_name: String,
    dates: Vec<String>,
) -> Result<Option<DatesOutsidePeriod>, String> {
    let dates = dates
        .iter()
        .map(|date| date.parse::<jiff::civil::Date>().map_err(|error| format!("invalid date {date}: {error}")))
        .collect::<Result<Vec<_>, _>>()?;
    if dates.is_empty() {
        return Ok(None);
    }
    let Some(year) = accounting_year(&state, profile_name).await? else {
        return Ok(None);
    };
    let outside = dates
        .iter()
        .enumerate()
        .filter(|(_, date)| !year.contains(**date))
        .map(|(index, _)| index)
        .collect::<Vec<_>>();
    Ok((!outside.is_empty()).then(|| DatesOutsidePeriod {
        period_start: year.start().to_string(),
        period_end: year.end().to_string(),
        outside,
    }))
}

#[tauri::command]
pub async fn list_period_balances(
    state: State<'_, AppState>,
    period_id: String,
    preview_revaluation: bool,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .list_period_balances(positive_id(&period_id, "period id")?, preview_revaluation)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn get_trial_balance(
    state: State<'_, AppState>,
    period_id: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .get_trial_balance(positive_id(&period_id, "period id")?)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[tauri::command]
pub async fn list_carry_forward(
    state: State<'_, AppState>,
    target_period_id: String,
) -> Result<serde_json::Value, String> {
    let response = client(&state)?
        .list_carry_forward(positive_id(&target_period_id, "target period id")?)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response)
}

#[derive(serde::Deserialize)]
pub struct FinancialReportInput {
    profile_name: String,
    period_id: String,
    first_period_id: String,
    basis: i32,
    closing_journals: Vec<ReportClosingInput>,
}

#[derive(serde::Deserialize)]
struct ReportClosingInput {
    journal_id: String,
    kind: i32,
    closing_account: String,
}

impl FinancialReportInput {
    fn into_request(
        self,
    ) -> Result<common::proto::kompress::accounting::FinancialReportRequest, String> {
        use common::proto::kompress::accounting::{
            FinancialReportBasis, FinancialReportRequest, TechnicalClosingJournal,
            TechnicalClosingKind,
        };
        let basis =
            FinancialReportBasis::try_from(self.basis).map_err(|_| "Invalid report basis")?;
        if basis == FinancialReportBasis::Unspecified || self.profile_name.trim().is_empty() {
            return Err("Choose a profile and report basis".into());
        }
        let first_period_id = if self.first_period_id == "0" {
            0
        } else {
            positive_id(&self.first_period_id, "first period id")?
        };
        let closing_journals = self
            .closing_journals
            .into_iter()
            .map(|item| {
                let kind = TechnicalClosingKind::try_from(item.kind)
                    .map_err(|_| "Invalid technical closing kind")?;
                if kind == TechnicalClosingKind::Unspecified {
                    return Err("Choose a technical closing kind".into());
                }
                Ok(TechnicalClosingJournal {
                    journal_id: positive_id(&item.journal_id, "journal id")?,
                    kind: kind.into(),
                    closing_account: normalize_account_number(item.closing_account)?,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok(FinancialReportRequest {
            profile_name: self.profile_name,
            period_id: positive_id(&self.period_id, "period id")?,
            first_period_id,
            basis: basis.into(),
            closing_journals,
        })
    }
}

fn financial_request<T>(
    state: &AppState,
    message: T,
) -> Result<
    (
        common::proto::kompress::accounting::financial_reports_client::FinancialReportsClient<
            tonic::transport::Channel,
        >,
        tonic::Request<T>,
    ),
    String,
> {
    let (channel, token) = {
        let guard = state
            .grpc
            .lock()
            .map_err(|_| "Connection state is unavailable")?;
        let client = guard.as_ref().ok_or("not connected")?;
        (client.channel.clone(), client.auth_token.clone())
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), message)
        .map_err(crate::commands::command_error)?;
    Ok((
        common::proto::kompress::accounting::financial_reports_client::FinancialReportsClient::new(
            channel,
        ),
        request,
    ))
}

#[tauri::command]
pub async fn preview_financial_reports(
    state: State<'_, AppState>,
    request: FinancialReportInput,
) -> Result<serde_json::Value, String> {
    let (mut client, request) = financial_request(&state, request.into_request()?)?;
    let response = client
        .preview_financial_reports(request)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response.into_inner())
}

#[tauri::command]
pub async fn finalize_financial_reports(
    state: State<'_, AppState>,
    request: FinancialReportInput,
) -> Result<serde_json::Value, String> {
    let (mut client, request) = financial_request(&state, request.into_request()?)?;
    let response = client
        .finalize_financial_reports(request)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response.into_inner())
}

#[tauri::command]
pub async fn get_financial_report(
    state: State<'_, AppState>,
    profile_name: String,
    report_id: String,
) -> Result<serde_json::Value, String> {
    let message = common::proto::kompress::accounting::GetFinancialReportRequest {
        profile_name,
        report_id: positive_id(&report_id, "report id")?,
    };
    let (mut client, request) = financial_request(&state, message)?;
    let response = client
        .get_financial_report(request)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response.into_inner())
}

#[tauri::command]
pub async fn list_financial_reports(
    state: State<'_, AppState>,
    profile_name: String,
    before_id: String,
) -> Result<serde_json::Value, String> {
    let before_id = if before_id == "0" {
        0
    } else {
        positive_id(&before_id, "before id")?
    };
    let message = common::proto::kompress::accounting::ListFinancialReportsRequest {
        profile_name,
        before_id,
        limit: 25,
    };
    let (mut client, request) = financial_request(&state, message)?;
    let response = client
        .list_financial_reports(request)
        .await
        .map_err(crate::commands::command_error)?;
    json_with_string_ids(response.into_inner())
}

pub(crate) fn format_account_number(number: &str) -> String {
    if number.len() > 3 && number.is_ascii() {
        format!("{}/{}", &number[..3], &number[3..])
    } else {
        number.to_owned()
    }
}

#[tauri::command]
pub fn normalize_account_number(value: String) -> Result<String, String> {
    common::account_number::normalize_account_number(&value)
}

#[tauri::command]
pub fn account_number_display(value: String) -> Result<String, String> {
    Ok(format_account_number(&normalize_account_number(value)?))
}

#[tauri::command]
pub fn account_report_tree(rows: Vec<serde_json::Value>) -> Result<serde_json::Value, String> {
    use common::iso_money::{money_from_strings, money_text};
    use serde_json::{Value, json};
    fn presentation(mut node: Value) -> Result<Value, String> {
        let row = if node["row"].is_object() { &node["row"] } else { &node["total"] };
        if let Some(amount) = row.get("amount") {
            let currency = amount["currency"].as_str().ok_or("Missing currency")?;
            let value = money_from_strings(currency, amount["amount"].as_str().ok_or("Missing amount")?)?;
            let contra = value.is_negative();
            let shown = if contra {
                money_from_strings(currency, "0")?.sub(value).map_err(|error| error.to_string())?
            } else { value };
            let display = json!({"amount": money_text(&shown), "currency": currency});
            node["display_amount"] = display;
            node["contra"] = contra.into();
        }
        Ok(node)
    }
    fn nodes(rows: &[Value], depth: usize) -> Result<Vec<Value>, String> {
        let mut groups = std::collections::BTreeMap::<String, Vec<Value>>::new();
        let mut result = Vec::new();
        for row in rows {
            let number = row["account"].as_str().ok_or("Missing account number")?;
            if number.is_empty() || !number.bytes().all(|byte| byte.is_ascii_digit()) {
                return Err("Invalid account number in report".into());
            }
            if depth > 3 || number.len() < depth {
                result.push(presentation(json!({"path": format!("account:{number}"), "number": number,
                    "label": format_account_number(number), "row": row, "children": [], "accounts": 1}))?);
            } else {
                groups.entry(number[..depth].to_owned()).or_default().push(row.clone());
            }
        }
        for (number, included) in groups {
            let mut total = included[0].clone();
            let object = total.as_object_mut().ok_or("Invalid report row")?;
            for field in ["amount", "opening_debit", "opening_credit", "period_debit", "period_credit", "closing_debit", "closing_credit"] {
                if !object.contains_key(field) { continue; }
                let currency = included[0][field]["currency"].as_str().ok_or("Missing currency")?;
                let mut sum = money_from_strings(currency, "0")?;
                for row in &included {
                    if row[field]["currency"].as_str() != Some(currency) { return Err("Report currency mismatch".into()); }
                    let amount = row[field]["amount"].as_str().ok_or("Missing amount")?;
                    sum = sum.add(money_from_strings(currency, amount)?).map_err(|error| error.to_string())?;
                }
                object.insert(field.into(), json!({"amount": money_text(&sum), "currency": currency}));
            }
            object.insert("account".into(), number.clone().into());
            object.insert("is_summary".into(), true.into());
            result.push(presentation(json!({"path": format!("prefix:{number}"), "number": number,
                "label": format_account_number(&number), "row": Value::Null, "total": total,
                "children": nodes(&included, depth + 1)?, "accounts": included.len()}))?);
        }
        Ok(result)
    }
    Ok(serde_json::Value::Array(nodes(&rows, 1)?))
}

#[cfg(test)]
mod account_number_tests {
    use super::*;

    #[test]
    fn account_number_formatting() {
        for (number, display) in [("123104", "123/104"), ("221", "221"), ("013", "013"), ("0131", "013/1")] {
            assert_eq!(format_account_number(number), display);
        }
    }

    #[test]
    fn account_number_normalizing() {
        for input in ["123/104", "123104"] {
            assert_eq!(normalize_account_number(input.into()).unwrap(), "123104");
        }
        for input in ["12a", "", "１２３", " 123"] {
            assert!(normalize_account_number(input.into()).is_err());
        }
        assert_eq!(normalize_account_number("013/1".into()).unwrap(), "0131");
    }

    #[test]
    fn account_number_tree_keeps_direct_rows_and_prefix_totals() {
        let rows = serde_json::json!([
            {"account": "221", "amount": {"amount": "1.01", "currency": "EUR"}},
            {"account": "2212", "amount": {"amount": "2.02", "currency": "EUR"}}
        ]);
        let tree = account_report_tree(rows.as_array().unwrap().clone()).unwrap();
        let synthetic = &tree[0]["children"][0]["children"][0];
        assert_eq!(synthetic["total"]["amount"]["amount"], "3.03");
        assert_eq!(synthetic["children"][0]["row"]["amount"]["amount"], "1.01");
        assert_eq!(synthetic["children"][1]["label"], "221/2");
        let filtered = account_report_tree(vec![rows[0].clone()]).unwrap();
        assert_eq!(filtered[0]["total"]["amount"]["amount"], "1.01");
    }
}

#[cfg(test)]
mod account_report_tests {
    use super::account_report_tree;

    #[test]
    fn prefix_totals_preserve_precision_zeros_and_contra_amounts() {
        let tree = account_report_tree(vec![
            serde_json::json!({"account": "013", "amount": {"amount": "-0.000000000000000001", "currency": "EUR"}}),
            serde_json::json!({"account": "0131", "amount": {"amount": "0.000000000000000002", "currency": "EUR"}}),
            serde_json::json!({"account": "13", "amount": {"amount": "9", "currency": "EUR"}}),
        ]).unwrap();
        assert_eq!(tree[0]["number"], "0");
        assert_eq!(tree[0]["total"]["amount"]["amount"], "0.000000000000000001");
        let own = &tree[0]["children"][0]["children"][0]["children"][0];
        assert_eq!(own["number"], "013");
        assert_eq!(own["contra"], true);
        assert_eq!(own["display_amount"]["amount"], "0.000000000000000001");
        assert_eq!(tree[1]["number"], "1");
    }
}
