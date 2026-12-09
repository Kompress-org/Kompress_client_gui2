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

#[derive(serde::Deserialize)]
pub struct InvoiceDocumentSource {
    table_name: String,
    record_id: String,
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
pub async fn generate_invoice_document(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    record_id: String,
    template_name: String,
    expected_template_version_id: String,
    data_json: String,
    additional_sources: Vec<InvoiceDocumentSource>,
) -> Result<serde_json::Value, String> {
    let record_id = record_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid record ID: {record_id}"))?;
    if record_id <= 0 {
        return Err("Record ID must be greater than zero".into());
    }
    let expected_template_version_id =
        expected_template_version_id
            .trim()
            .parse::<i64>()
            .map_err(|_| {
                format!("Invalid expected template version ID: {expected_template_version_id}")
            })?;
    if expected_template_version_id <= 0 {
        return Err("Expected template version ID must be greater than zero".into());
    }
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let details = client
        .get_profile_details(profile_name.clone())
        .await
        .map_err(crate::commands::command_error)?;
    let table_ids = details
        .tables
        .into_iter()
        .map(|table| (table.name, (table.id, table.profile_name)))
        .collect::<std::collections::HashMap<_, _>>();
    let (table_def_id, source_profile) = table_ids
        .get(&table_name)
        .cloned()
        .ok_or_else(|| format!("Table '{profile_name}.{table_name}' was not found"))?;
    let mut source_records = vec![common::proto::kompress::document_data::SourceRecord {
        profile_name: source_profile,
        table_name: table_name.clone(),
        table_def_id,
        record_id,
    }];
    let mut seen = std::collections::HashSet::from([(table_name.clone(), record_id)]);
    for source in additional_sources {
        let source_id = source.record_id.trim().parse::<i64>().map_err(|_| {
            format!(
                "Invalid record ID for table '{}': {}",
                source.table_name, source.record_id
            )
        })?;
        if source_id <= 0 || !seen.insert((source.table_name.clone(), source_id)) {
            continue;
        }
        let (source_table_id, source_profile) =
            table_ids.get(&source.table_name).cloned().ok_or_else(|| {
                format!(
                    "Table '{}.{}' was not found",
                    profile_name, source.table_name
                )
            })?;
        source_records.push(common::proto::kompress::document_data::SourceRecord {
            profile_name: source_profile,
            table_name: source.table_name,
            table_def_id: source_table_id,
            record_id: source_id,
        });
    }
    let request = common::proto::kompress::document_data::SaveDocumentRequest {
        profile_name,
        source_records,
        template_name,
        data_json,
        expected_template_version_id,
    };
    let resp = client
        .save_document(request)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[tauri::command]
pub async fn list_documents(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: Option<String>,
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
    let resp = client
        .get_document(req)
        .await
        .map_err(crate::commands::command_error)?;
    if let Some(document) = &resp.document {
        parse_document_change_kind(document.change_kind)?;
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
    let resp = client
        .get_document_version(req)
        .await
        .map_err(crate::commands::command_error)?;
    if let Some(document) = &resp.document {
        parse_document_change_kind(document.change_kind)?;
    }
    document_json(resp)
}

#[tauri::command]
pub async fn get_document_template(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: String,
    template_version_id: String,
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
    };
    let resp = client
        .get_document_template_version(request)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[tauri::command]
pub async fn save_document(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::kompress::document_data::SaveDocumentRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .save_document(req)
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
