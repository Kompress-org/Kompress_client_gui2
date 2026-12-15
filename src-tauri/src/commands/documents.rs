use crate::state::AppState;
use common::proto::kompress::document_data::{DocumentDataChangeKind, DocumentFormat};
use tauri::State;

/// The document provider a template is written for, as the UI names it.
#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InvoiceTemplateFormat {
    Typst,
    Text,
}

impl InvoiceTemplateFormat {
    fn proto(self) -> DocumentFormat {
        match self {
            Self::Typst => DocumentFormat::Typst,
            Self::Text => DocumentFormat::PlainText,
        }
    }
}

fn parse_document_change_kind(value: i32) -> Result<DocumentDataChangeKind, String> {
    match DocumentDataChangeKind::try_from(value) {
        Ok(kind @ (DocumentDataChangeKind::Generated | DocumentDataChangeKind::UserAdjustment)) => {
            Ok(kind)
        }
        _ => Err(format!("Invalid document snapshot change kind: {value}")),
    }
}

fn positive_id(value: &str) -> Result<i64, String> {
    value.trim().parse::<i64>().ok().filter(|id| *id > 0)
        .ok_or_else(|| format!("Invalid document source or template ID: {value}"))
}

fn document_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn stringify_ids(value: &mut serde_json::Value) -> Result<(), String> {
        match value {
            serde_json::Value::Object(object) => {
                for (name, item) in object.iter_mut() {
                    if name == "pdf_layout" && !item.is_null() {
                        let proto: common::proto::kompress::document_data::TextPdfLayout =
                            serde_json::from_value(item.clone()).map_err(crate::commands::command_error)?;
                        let layout = common::text_pdf::TextPdfLayout::try_from(proto)?;
                        *item = serde_json::to_value(layout).map_err(crate::commands::command_error)?;
                    } else if name == "format" {
                        let label = item
                            .as_i64()
                            .and_then(|value| DocumentFormat::try_from(value as i32).ok())
                            .and_then(|format| match format {
                                DocumentFormat::Typst => Some("typst"),
                                DocumentFormat::PlainText => Some("text"),
                                DocumentFormat::Unspecified => None,
                            });
                        if let Some(label) = label {
                            *item = serde_json::Value::String(label.into());
                        }
                    } else if matches!(
                        name.as_str(),
                        "id" | "template_id"
                            | "document_id"
                            | "snapshot_id"
                            | "archive_entry_id"
                            | "schema_id"
                            | "template_version_id"
                            | "table_def_id"
                            | "record_id"
                    ) {
                        if let Some(number) = item.as_i64() {
                            *item = serde_json::Value::String(number.to_string());
                        }
                    } else {
                        stringify_ids(item)?;
                    }
                }
            }
            serde_json::Value::Array(items) => {
                for item in items {
                    stringify_ids(item)?;
                }
            }
            _ => {}
        }
        Ok(())
    }
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    stringify_ids(&mut value)?;
    Ok(value)
}

#[tauri::command]
pub async fn list_enabled_document_templates(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .list_enabled_document_templates(profile_name)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[tauri::command]
pub async fn list_document_templates(
    state: State<'_, AppState>,
    search: String,
    format: InvoiceTemplateFormat,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .list_document_templates(
            format.proto(),
            search,
            500,
        )
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[tauri::command]
pub async fn register_invoice_template(
    state: State<'_, AppState>,
    template_name: String,
    input_table_name: String,
    template_source: String,
    renderer_version: String,
    format: InvoiceTemplateFormat,
    pdf_layout: Option<common::text_pdf::TextPdfLayout>,
) -> Result<serde_json::Value, String> {
    // Text is rendered by the server, so its renderer is the server's.
    let renderer_version = match format {
        InvoiceTemplateFormat::Typst => renderer_version,
        InvoiceTemplateFormat::Text => common::text_template::VERSION.into(),
    };
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let request = common::proto::kompress::document_data::RegisterDocumentTemplateRequest {
        template_name,
        input_table_name,
        template_source,
        renderer_version,
        format: format.proto().into(),
        pdf_layout: pdf_layout.map(Into::into),
    };
    let resp = client
        .register_document_template(request)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[tauri::command]
pub async fn get_record_document(
    state: State<'_, AppState>,
    profile_name: String,
    template_name: String,
    expected_template_version_id: String,
    record_id: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let request = common::proto::kompress::document_data::PrepareDocumentRequest {
        profile_name,
        template_name,
        expected_template_version_id: positive_id(&expected_template_version_id)?,
        record_id: positive_id(&record_id)?,
    };
    let response = client.get_record_document(request).await.map_err(crate::commands::command_error)?;
    document_json(response)
}

#[tauri::command]
pub async fn list_documents(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: Option<String>,
    record_id: Option<String>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = common::proto::kompress::document_data::GetDocumentsRequest {
        schema_id: None,
        limit: 500,
        template_name: None,
        source_profile_name: Some(profile_name.clone()),
        source_table_name: table_name,
        source_record_id: record_id.as_deref().map(positive_id).transpose()?,
        profile_name,
    };
    let resp = client
        .get_documents(req)
        .await
        .map_err(crate::commands::command_error)?;
    for document in &resp.documents {
        parse_document_change_kind(document.change_kind)?;
    }
    document_json(resp)
}

fn prepare_document_detail(document: &mut common::proto::kompress::document_data::Document) -> Result<(), String> {
    parse_document_change_kind(document.change_kind)?;
    // Format the editable copy here to preserve integers outside JavaScript's safe range.
    let data: serde_json::Value = serde_json::from_str(&document.data_json).map_err(crate::commands::command_error)?;
    document.data_json = serde_json::to_string_pretty(&data).map_err(crate::commands::command_error)?;
    Ok(())
}

#[tauri::command]
pub async fn get_document(
    state: State<'_, AppState>,
    profile_name: String,
    id: String,
) -> Result<serde_json::Value, String> {
    let id = id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid document ID: {id}"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = common::proto::kompress::document_data::GetDocumentRequest {
        document_id: id,
        profile_name,
    };
    let mut resp = client
        .get_document(req)
        .await
        .map_err(crate::commands::command_error)?;
    if let Some(document) = &mut resp.document {
        prepare_document_detail(document)?;
    }
    document_json(resp)
}

#[tauri::command]
pub async fn get_document_version(
    state: State<'_, AppState>,
    profile_name: String,
    id: String,
    version: i32,
) -> Result<serde_json::Value, String> {
    let id = id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid document ID: {id}"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = common::proto::kompress::document_data::GetDocumentVersionRequest {
        document_id: id,
        version_number: version,
        profile_name,
    };
    let mut resp = client
        .get_document_version(req)
        .await
        .map_err(crate::commands::command_error)?;
    if let Some(document) = &mut resp.document {
        prepare_document_detail(document)?;
    }
    document_json(resp)
}

#[tauri::command]
pub async fn get_document_template(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: String,
    template_version_id: String,
    version_number: i32,
) -> Result<serde_json::Value, String> {
    let document_id = document_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid document ID: {document_id}"))?;
    let template_version_id = template_version_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid template version ID: {template_version_id}"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let request = common::proto::kompress::document_data::GetDocumentTemplateVersionRequest {
        template_version_id,
        document_id,
        profile_name,
        version_number,
    };
    let resp = client
        .get_document_template_version(request)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentAction {
    StartDraft,
    DiscardDraft,
    Finalize,
}

#[tauri::command]
pub async fn change_document_state(
    state: State<'_, AppState>,
    action: DocumentAction,
    profile_name: String,
    document_id: String,
    expected_version_number: i32,
) -> Result<(), String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let request = common::proto::kompress::document_data::DocumentRevisionRequest {
        profile_name,
        document_id: positive_id(&document_id)?,
        expected_version_number,
    };
    match action {
        DocumentAction::StartDraft => client.start_document_draft(request).await.map(|_| ()),
        DocumentAction::DiscardDraft => client.discard_document_draft(request).await.map(|_| ()),
        DocumentAction::Finalize => client.finalize_document(request).await.map(|_| ()),
    }.map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn update_document(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: String,
    expected_version_number: i32,
    data_json: String,
) -> Result<serde_json::Value, String> {
    let document_id = document_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid document ID: {document_id}"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = common::proto::kompress::document_data::UpdateDocumentRequest {
        document_id,
        data_json,
        profile_name,
        expected_version_number,
    };
    let resp = client
        .update_document(req)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::document_data::{Document, SourceRecord};

    #[test]
    fn document_sources_keep_global_ownership_and_exact_ids() {
        let source = SourceRecord {
            profile_name: "global".into(),
            table_name: "adresar".into(),
            table_def_id: 9_007_199_254_740_993,
            record_id: i64::MAX,
        };
        let response = document_json(Document {
            source_records: vec![source.clone()],
            ..Default::default()
        }).unwrap();
        let wire = response["source_records"][0].clone();
        assert_eq!(wire["record_id"], i64::MAX.to_string());
        assert_eq!(wire["profile_name"], source.profile_name);
        assert_eq!(wire["table_def_id"], source.table_def_id.to_string());
        assert_eq!(positive_id(wire["record_id"].as_str().unwrap()).unwrap(), source.record_id);
        assert!(positive_id("0").is_err());
    }
}
