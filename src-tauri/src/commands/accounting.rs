use crate::state::AppState;
use common::proto::komp_ac::accounting::{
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
    fn visit(value: &mut serde_json::Value) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, item) in object {
                    if key == "id" || key.ends_with("_id") {
                        if let Some(id) = item.as_i64() {
                            *item = serde_json::Value::String(id.to_string());
                            continue;
                        }
                    }
                    visit(item);
                }
            }
            serde_json::Value::Array(items) => items.iter_mut().for_each(visit),
            _ => {}
        }
    }
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    visit(&mut value);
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
    ) -> Result<common::proto::komp_ac::accounting::FinancialReportRequest, String> {
        use common::proto::komp_ac::accounting::{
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
                    closing_account: item.closing_account,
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
        common::proto::komp_ac::accounting::financial_reports_client::FinancialReportsClient<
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
    let request = komp_app::transport::authenticated_request(token.as_deref(), message)
        .map_err(crate::commands::command_error)?;
    Ok((
        common::proto::komp_ac::accounting::financial_reports_client::FinancialReportsClient::new(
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
    let message = common::proto::komp_ac::accounting::GetFinancialReportRequest {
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
    let message = common::proto::komp_ac::accounting::ListFinancialReportsRequest {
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
