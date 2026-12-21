//! Invoices from the records of a profile's own tables. The server reads,
//! calculates and saves them; record ids cross the webview as strings.

use common::proto::kompress::einvoicing as api;
use tauri::State;

use super::service;
use crate::commands::documents::positive_id;
use crate::{commands::command_error, state::AppState};

const NO_RESULT: &str = "The server returned no invoice result";

#[derive(serde::Deserialize)]
pub struct SourceRecord {
    profile_name: String,
    table_name: String,
    record_id: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Prepared {
    Prepared { draft: Option<api::InvoiceDraft>, missing: Vec<api::InvoiceFieldPlace>, invoice_ids: Vec<String> },
    Problem(api::InvoiceProblem),
}

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Created {
    Created(String),
    Existing(String),
    Problem(api::InvoiceProblem),
}

fn prepared(response: api::PrepareInvoiceResponse) -> Result<Prepared, String> {
    use api::prepare_invoice_response::Result as Outcome;
    Ok(match response.result.ok_or(NO_RESULT)? {
        Outcome::Prepared(prepared) => Prepared::Prepared {
            draft: prepared.draft,
            missing: prepared.missing,
            invoice_ids: prepared.invoice_ids.iter().map(i64::to_string).collect(),
        },
        Outcome::Problem(problem) => Prepared::Problem(problem),
    })
}

fn created(response: api::CreateInvoiceResponse) -> Result<Created, String> {
    use api::create_invoice_response::Result as Outcome;
    Ok(match response.result.ok_or(NO_RESULT)? {
        Outcome::CreatedInvoiceId(id) => Created::Created(id.to_string()),
        Outcome::ExistingInvoiceId(id) => Created::Existing(id.to_string()),
        Outcome::Problem(problem) => Created::Problem(problem),
    })
}

#[tauri::command]
pub async fn einvoicing_put_invoice_source(
    state: State<'_, AppState>,
    payload: api::PutInvoiceSourceRequest,
) -> Result<api::InvoiceSource, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.put_invoice_source(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_invoice_sources(
    state: State<'_, AppState>,
    payload: api::ListInvoiceSourcesRequest,
) -> Result<api::ListInvoiceSourcesResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.list_invoice_sources(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_delete_invoice_source(
    state: State<'_, AppState>,
    payload: api::DeleteInvoiceSourceRequest,
) -> Result<api::DeleteInvoiceSourceResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.delete_invoice_source(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_prepare_invoice(
    state: State<'_, AppState>,
    record: SourceRecord,
) -> Result<Prepared, String> {
    let payload = api::PrepareInvoiceRequest {
        profile_name: record.profile_name,
        table_name: record.table_name,
        record_id: positive_id(&record.record_id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    prepared(service.prepare_invoice(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_calculate_invoice(
    state: State<'_, AppState>,
    payload: api::CalculateInvoiceRequest,
) -> Result<api::CalculateInvoiceResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.calculate_invoice(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_create_invoice(
    state: State<'_, AppState>,
    record: SourceRecord,
    draft: api::InvoiceDraft,
    repeat: bool,
) -> Result<Created, String> {
    let payload = api::CreateInvoiceRequest {
        profile_name: record.profile_name,
        table_name: record.table_name,
        record_id: positive_id(&record.record_id)?,
        draft: Some(draft),
        repeat,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    created(service.create_invoice(request).await.map_err(command_error)?.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invoice_ids_reach_the_webview_exactly() {
        use api::create_invoice_response::Result as Outcome;
        let answer = |result| serde_json::to_value(created(api::CreateInvoiceResponse { result }).unwrap()).unwrap();
        assert_eq!(answer(Some(Outcome::CreatedInvoiceId(i64::MAX))), serde_json::json!({"created": i64::MAX.to_string()}));
        assert_eq!(answer(Some(Outcome::ExistingInvoiceId(7))), serde_json::json!({"existing": "7"}));
        assert!(created(api::CreateInvoiceResponse { result: None }).is_err());
        let response = api::PrepareInvoiceResponse {
            result: Some(api::prepare_invoice_response::Result::Prepared(api::PreparedInvoice {
                invoice_ids: vec![i64::MAX],
                ..Default::default()
            })),
        };
        let value = serde_json::to_value(prepared(response).unwrap()).unwrap();
        assert_eq!(value["prepared"]["invoice_ids"], serde_json::json!([i64::MAX.to_string()]));
    }

    /// The shapes `erp/wire.ts` sends and reads.
    #[test]
    fn drafts_and_mappings_keep_their_shape() {
        let draft = serde_json::json!({
            "header": [{"field": 1, "value": {"Text": "VF1"}}, {"field": 11, "value": {"Money": {"amount": "4.50", "currency": "EUR"}}}],
            "seller": [], "buyer": [], "references": [], "payments": [{"values": []}],
            "lines": [{"values": [], "adjustments": [{"kind": 2, "values": []}]}],
            "adjustments": [], "exemption_reason": "",
        });
        let parsed: api::InvoiceDraft = serde_json::from_value(draft.clone()).unwrap();
        assert_eq!(parsed.lines[0].adjustments[0].kind(), api::InvoiceAdjustmentKind::Charge);
        assert_eq!(serde_json::to_value(parsed).unwrap(), draft);
        let source = serde_json::json!({
            "profile_name": "A", "table_name": "orders", "line_table": "items", "line_link_column": "order",
            "fields": [
                {"section": 1, "field": 7, "source": {"Constant": "EUR"}},
                {"section": 3, "field": 14, "source": {"Column": {"column": "name", "link_column": "customer",
                    "translations": [{"source_value": "a", "invoice_value": "b"}]}}},
            ],
        });
        let parsed: api::InvoiceSource = serde_json::from_value(source.clone()).unwrap();
        assert_eq!(serde_json::to_value(parsed).unwrap(), source);
    }
}
