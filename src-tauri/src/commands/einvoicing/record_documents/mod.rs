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

fn unknown() -> String {
    "Unknown document layout".into()
}

/// Nothing is chosen with zero, so it is as invalid here as a number from a newer client.
fn standard_layout(document: i32, language: i32) -> Result<api::StandardLayout, String> {
    let document = api::StandardDocument::try_from(document).map_err(|_| unknown())?;
    let language = standard_language(Some(language))?;
    if document == api::StandardDocument::Unspecified
        || language == api::DocumentLanguage::Unspecified
    {
        return Err(unknown());
    }
    Ok(api::StandardLayout {
        document: document.into(),
        language: language.into(),
    })
}

/// The language of the standard invoice, or none when a template prints it.
pub(super) fn standard_language(language: Option<i32>) -> Result<api::DocumentLanguage, String> {
    api::DocumentLanguage::try_from(language.unwrap_or_default()).map_err(|_| unknown())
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
    use api::invoice_document_request::Layout;
    let payload = api::InvoiceDocumentRequest {
        profile_name,
        record_id: positive_id(&record_id)?,
        layout: Some(match layout {
            DocumentLayout::Template(template) => Layout::Template(template.proto()?),
            DocumentLayout::Standard { document, language } => {
                Layout::Standard(standard_layout(document, language)?)
            }
        }),
    };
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
        serde_json::json!({ "pages": document.pages }),
        document.content,
    )?))
}
