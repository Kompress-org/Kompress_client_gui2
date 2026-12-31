//! Documents of the invoice that follows a saved record.
use super::printed::TemplateChoice;
use super::{
    AppState, INVOICE_FILES_LIMIT, State, api, command_error, invoice_files_response,
    json_with_string_ids, positive_id, service,
};

/// A template of the invoice table, or a standard layout in one language.
#[derive(serde::Deserialize)]
pub enum DocumentLayout {
    Template(TemplateChoice),
    Standard { document: i32, language: i32 },
}

impl DocumentLayout {
    pub(super) fn request(
        self,
        profile_name: String,
        record_id: &str,
    ) -> Result<api::InvoiceDocumentRequest, String> {
        use api::invoice_document_request::Layout;
        let layout = match self {
            Self::Template(template) => Layout::Template(template.proto()?),
            // The server refuses a number it does not know, zero included.
            Self::Standard { document, language } => {
                Layout::Standard(api::StandardLayout { document, language })
            }
        };
        Ok(api::InvoiceDocumentRequest {
            profile_name,
            record_id: positive_id(record_id)?,
            layout: Some(layout),
        })
    }
}

#[tauri::command]
pub async fn einvoicing_list_record_invoices(
    state: State<'_, AppState>,
    profile_name: String,
    source_profile_name: String,
    source_table_name: String,
    record_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::RecordInvoicesRequest {
        profile_name,
        source_profile_name,
        source_table_name,
        record_id: positive_id(&record_id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .list_record_invoices(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn einvoicing_render_document(
    state: State<'_, AppState>,
    profile_name: String,
    record_id: String,
    layout: DocumentLayout,
) -> Result<tauri::ipc::Response, String> {
    let payload = layout.request(profile_name, &record_id)?;
    let (service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let document = service
        .max_decoding_message_size(INVOICE_FILES_LIMIT)
        .render_invoice_document(request)
        .await
        .map_err(command_error)?
        .into_inner();
    Ok(tauri::ipc::Response::new(invoice_files_response(
        serde_json::json!({ "pages": document.pages, "warnings": document.warnings }),
        document.content,
    )?))
}
