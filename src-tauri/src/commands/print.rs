use crate::state::AppState;
use common::proto::kompress::document_data::{
    DocumentPdf, DocumentRevisionRequest, RenderDocumentPreviewRequest, render_document_preview_request::Source,
};
use tauri::State;

#[derive(serde::Serialize)]
pub struct TypstStatus {
    available: bool,
    version: String,
    error: String,
}

fn client(state: &AppState) -> Result<crate::grpc::GrpcClient, String> {
    crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".into())
}

#[tauri::command]
pub async fn get_typst_status(state: State<'_, AppState>) -> Result<TypstStatus, String> {
    let mut client = client(&state)?;
    Ok(match client.get_document_renderer().await {
        Ok(renderer) => TypstStatus {
            available: true,
            version: renderer.version,
            error: String::new(),
        },
        Err(error) => TypstStatus {
            available: false,
            version: String::new(),
            error: crate::commands::command_error(error),
        },
    })
}

#[tauri::command]
pub async fn render_template(_state: State<'_, AppState>, path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("Failed to read template '{}': {e}", path))
}

#[tauri::command]
pub fn render_text_invoice(template_source: String, data_json: String) -> Result<String, String> {
    let data: serde_json::Value = serde_json::from_str(&data_json)
        .map_err(|e| format!("Invoice data is not valid JSON: {e}"))?;
    common::text_template::render(&template_source, &data).map_err(crate::commands::command_error)
}

// One JSON line carries the optional native text and PDF metadata. Transfer
// the PDF itself as binary IPC, even for text documents with a stored PDF.
pub(super) fn document_file(text: Option<&str>, pdf: DocumentPdf) -> Result<tauri::ipc::Response, String> {
    let mut bytes = serde_json::to_vec(&serde_json::json!({
        "compiler_version": pdf.renderer_version, "pages": pdf.pages, "text": text, "warnings": pdf.warnings,
    })).map_err(crate::commands::command_error)?;
    bytes.push(b'\n');
    bytes.extend(pdf.content);
    Ok(tauri::ipc::Response::new(bytes))
}

async fn preview(state: &AppState, request: RenderDocumentPreviewRequest) -> Result<tauri::ipc::Response, String> {
    let mut client = client(state)?;
    let pdf = client.render_document_preview(request).await.map_err(crate::commands::command_error)?;
    document_file(None, pdf)
}

#[tauri::command]
pub async fn preview_document_pdf(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: String,
    version_number: i32,
    layout: Option<common::text_pdf::TextPdfLayout>,
) -> Result<tauri::ipc::Response, String> {
    preview(&state, RenderDocumentPreviewRequest {
        source: Some(Source::Revision(DocumentRevisionRequest {
            profile_name,
            document_id: super::documents::positive_id(&document_id)?,
            expected_version_number: version_number,
        })),
        pdf_layout: layout.map(Into::into),
        ..Default::default()
    }).await
}

#[tauri::command]
pub async fn render_invoice_pdf(
    state: State<'_, AppState>,
    profile_name: String,
    template_source: String,
    data_json: String,
) -> Result<tauri::ipc::Response, String> {
    preview(&state, RenderDocumentPreviewRequest {
        profile_name,
        source: Some(Source::TemplateSource(template_source)),
        data_json,
        pdf_layout: None,
    }).await
}

#[tauri::command]
pub async fn render_text_pdf(
    state: State<'_, AppState>,
    profile_name: String,
    text: String,
    layout: Option<common::text_pdf::TextPdfLayout>,
) -> Result<tauri::ipc::Response, String> {
    preview(&state, RenderDocumentPreviewRequest {
        profile_name,
        source: Some(Source::Text(text)),
        data_json: String::new(),
        pdf_layout: layout.map(Into::into),
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::ipc::{InvokeResponseBody, IpcResponse};

    #[test]
    fn a_document_file_carries_the_template_warnings_before_the_pdf() {
        let file = document_file(None, DocumentPdf {
            content: b"%PDF-1.7\n%%EOF".to_vec(),
            renderer_version: "typst".into(),
            pages: 1,
            warnings: vec!["Chýbajú údaje: číslo faktúry\ndátum splatnosti".into()],
        }).unwrap();
        let InvokeResponseBody::Raw(bytes) = file.body().unwrap() else { panic!("the PDF is binary") };
        let end = bytes.iter().position(|byte| *byte == b'\n').unwrap();
        let metadata: serde_json::Value = serde_json::from_slice(&bytes[..end]).unwrap();
        assert_eq!(metadata["warnings"], serde_json::json!(["Chýbajú údaje: číslo faktúry\ndátum splatnosti"]));
        assert_eq!(&bytes[end + 1..], b"%PDF-1.7\n%%EOF");
    }
}
