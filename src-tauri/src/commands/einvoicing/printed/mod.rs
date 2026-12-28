//! The company's own PDF of an invoice, issued alone or with an accepted eFaktúra.
use common::proto::kompress::document_data::DocumentRevisionRequest;

use super::{AppState, State, api, command_error, json_with_string_ids, positive_id, service};

/// An open invoice, or an accepted one named by its delivery.
#[derive(serde::Deserialize)]
pub enum InvoiceTarget {
    Record(String),
    Delivery(String),
}

/// An attached template as a list gave it, with its ID as text.
#[derive(serde::Deserialize)]
pub struct TemplateChoice {
    profile_name: String,
    template_name: String,
    template_version_id: String,
    may_use: bool,
}

impl TemplateChoice {
    pub(super) fn proto(self) -> Result<api::InvoiceTemplate, String> {
        Ok(api::InvoiceTemplate {
            template_version_id: positive_id(&self.template_version_id)?,
            profile_name: self.profile_name,
            template_name: self.template_name,
            may_use: self.may_use,
        })
    }
}

/// The draft that a check saved and the person looked at.
#[derive(serde::Deserialize)]
pub struct ReviewedDraft {
    profile_name: String,
    document_id: String,
    expected_version_number: i32,
}

#[tauri::command]
pub async fn einvoicing_check_printed(
    state: State<'_, AppState>,
    profile_name: String,
    target: InvoiceTarget,
    template: TemplateChoice,
) -> Result<serde_json::Value, String> {
    use api::check_printed_invoice_request::Invoice;
    let invoice = match target {
        InvoiceTarget::Record(id) => Invoice::RecordId(positive_id(&id)?),
        InvoiceTarget::Delivery(id) => Invoice::DeliveryId(positive_id(&id)?),
    };
    let payload = api::CheckPrintedInvoiceRequest {
        profile_name,
        invoice: Some(invoice),
        template: Some(template.proto()?),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .check_printed_invoice(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn einvoicing_issue_printed(
    state: State<'_, AppState>,
    profile_name: String,
    target: InvoiceTarget,
    revision: ReviewedDraft,
) -> Result<serde_json::Value, String> {
    use api::issue_printed_invoice_request::Invoice;
    let invoice = match target {
        InvoiceTarget::Record(id) => Invoice::RecordId(positive_id(&id)?),
        InvoiceTarget::Delivery(id) => Invoice::DeliveryId(positive_id(&id)?),
    };
    let payload = api::IssuePrintedInvoiceRequest {
        profile_name,
        invoice: Some(invoice),
        revision: Some(DocumentRevisionRequest {
            document_id: positive_id(&revision.document_id)?,
            profile_name: revision.profile_name,
            expected_version_number: revision.expected_version_number,
        }),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .issue_printed_invoice(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn einvoicing_list_printed(
    state: State<'_, AppState>,
    profile_name: String,
    before_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ListPrintedInvoicesRequest {
        profile_name,
        before_id: if before_id == "0" {
            0
        } else {
            positive_id(&before_id)?
        },
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .list_printed_invoices(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}
