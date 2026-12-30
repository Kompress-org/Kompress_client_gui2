//! Printed invoice history and shared invoice and template choices.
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
