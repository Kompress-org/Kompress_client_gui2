use crate::state::AppState;
use common::proto::kompress::document_data::{
    DocumentDataChangeKind, DocumentFormat, DocumentRevisionRequest, DocumentState, DocumentTemplateDeletionTable,
    DocumentTemplateRetainedTable, FinalizeDocumentRequest, GetDocumentResponse, GetDocumentTemplateVersionRequest,
    GetDocumentVersionRequest, RefreshDocumentDraftRequest,
};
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

pub(super) fn positive_id(value: &str) -> Result<i64, String> {
    value.trim().parse::<i64>().ok().filter(|id| *id > 0)
        .ok_or_else(|| format!("Invalid document source or template ID: {value}"))
}

pub(super) fn document_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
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
                    } else if name == "preview_snapshot_ids" {
                        if let Some(ids) = item.as_array_mut() {
                            for id in ids {
                                if let Some(number) = id.as_i64() {
                                    *id = serde_json::Value::String(number.to_string());
                                }
                            }
                        }
                    } else if matches!(
                        name.as_str(),
                        "id" | "template_id"
                            | "document_id"
                            | "snapshot_id"
                            | "archive_entry_id"
                            | "schema_id"
                            | "template_version_id"
                            | "applied_template_version_id"
                            | "attachment_id"
                            | "attachment_schema_id"
                            | "parent_link_column_id"
                            | "table_definition_id"
                            | "table_revision"
                            | "table_def_id"
                            | "record_id"
                            | "row_version"
                            | "column_id"
                            | "position_version"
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

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReviewedTemplateTable {
    table_definition_id: String,
    schema_id: String,
    profile_name: String,
    table_name: String,
    table_revision: String,
    applied_template_version_id: String,
}

impl TryFrom<ReviewedTemplateTable> for DocumentTemplateDeletionTable {
    type Error = String;

    fn try_from(table: ReviewedTemplateTable) -> Result<Self, String> {
        Ok(Self {
            table_definition_id: positive_id(&table.table_definition_id)?,
            schema_id: positive_id(&table.schema_id)?,
            profile_name: table.profile_name,
            table_name: table.table_name,
            table_revision: positive_id(&table.table_revision)?,
            applied_template_version_id: positive_id(&table.applied_template_version_id)?,
        })
    }
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReviewedRetainedTable {
    table_definition_id: String,
    schema_id: String,
    profile_name: String,
    table_name: String,
    table_revision: String,
    applied_template_version_id: String,
    attachment_id: String,
    attachment_profile_name: String,
    has_rows: bool,
    attachment_schema_id: String,
    collection_path: String,
    parent_link_column_id: Option<String>,
}

impl TryFrom<ReviewedRetainedTable> for DocumentTemplateRetainedTable {
    type Error = String;

    fn try_from(table: ReviewedRetainedTable) -> Result<Self, String> {
        Ok(Self {
            table_definition_id: positive_id(&table.table_definition_id)?,
            schema_id: positive_id(&table.schema_id)?,
            profile_name: table.profile_name,
            table_name: table.table_name,
            table_revision: positive_id(&table.table_revision)?,
            applied_template_version_id: positive_id(&table.applied_template_version_id)?,
            attachment_id: positive_id(&table.attachment_id)?,
            attachment_profile_name: table.attachment_profile_name,
            has_rows: table.has_rows,
            attachment_schema_id: positive_id(&table.attachment_schema_id)?,
            collection_path: table.collection_path,
            parent_link_column_id: table.parent_link_column_id.as_deref().map(positive_id).transpose()?,
        })
    }
}

#[tauri::command]
pub async fn review_document_template_deletion(
    state: State<'_, AppState>,
    expected_template_version_id: String,
    profile_name: Option<String>,
) -> Result<serde_json::Value, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let review = client.review_document_template_deletion(positive_id(&expected_template_version_id)?, profile_name)
        .await.map_err(crate::commands::command_error)?;
    document_json(review)
}

#[tauri::command]
pub async fn save_profile_document_template(
    state: State<'_, AppState>,
    profile_name: String,
    template_name: String,
    template_source: String,
    renderer_version: String,
    format: InvoiceTemplateFormat,
    existing_tables: common::proto::kompress::document_data::TextTemplateAttachment,
    pdf_layout: Option<common::text_pdf::TextPdfLayout>,
    expected_template_version_id: Option<String>,
) -> Result<(), String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let request = common::proto::kompress::document_data::SaveProfileDocumentTemplateRequest {
        profile_name,
        template_name,
        template_source,
        format: format.proto().into(),
        renderer_version: match format {
            InvoiceTemplateFormat::Text => common::text_template::VERSION.into(),
            InvoiceTemplateFormat::Typst => renderer_version,
        },
        existing_tables: Some(existing_tables),
        pdf_layout: pdf_layout.map(Into::into),
        expected_template_version_id: expected_template_version_id.as_deref().map(positive_id).transpose()?,
    };
    client.save_profile_document_template(request).await.map_err(crate::commands::command_error)?;
    Ok(())
}

#[tauri::command]
pub async fn delete_profile_document_template(
    state: State<'_, AppState>,
    profile_name: String,
    expected_template_version_id: String,
    expected_retained_tables: Vec<ReviewedRetainedTable>,
    expected_preview_snapshot_ids: Vec<String>,
) -> Result<(), String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let retained = expected_retained_tables.into_iter()
        .map(DocumentTemplateRetainedTable::try_from).collect::<Result<Vec<_>, _>>()?;
    let previews = expected_preview_snapshot_ids.iter().map(|id| positive_id(id)).collect::<Result<Vec<_>, _>>()?;
    client.delete_profile_document_template(profile_name, positive_id(&expected_template_version_id)?, retained, previews)
        .await.map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    Ok(())
}

#[tauri::command]
pub async fn delete_document_template(
    state: State<'_, AppState>,
    expected_template_version_id: String,
    expected_deletion_tables: Vec<ReviewedTemplateTable>,
    expected_retained_tables: Vec<ReviewedRetainedTable>,
) -> Result<(), String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let tables = expected_deletion_tables.into_iter()
        .map(DocumentTemplateDeletionTable::try_from).collect::<Result<Vec<_>, _>>()?;
    let retained = expected_retained_tables.into_iter()
        .map(DocumentTemplateRetainedTable::try_from).collect::<Result<Vec<_>, _>>()?;
    client.delete_document_template(positive_id(&expected_template_version_id)?, tables, retained)
        .await.map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    Ok(())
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

fn document_detail(
    mut document: Option<common::proto::kompress::document_data::Document>,
) -> Result<serde_json::Value, String> {
    if let Some(item) = &mut document {
        parse_document_change_kind(item.change_kind)?;
        let data: serde_json::Value = serde_json::from_str(&item.data_json).map_err(crate::commands::command_error)?;
        item.data_json = serde_json::to_string_pretty(&data).map_err(crate::commands::command_error)?;
    }
    document_json(GetDocumentResponse { document })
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
    document_detail(resp.document)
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
    let req = GetDocumentVersionRequest {
        document_id: id,
        version_number: version,
        profile_name,
    };
    let resp = client
        .get_document_version(req)
        .await
        .map_err(crate::commands::command_error)?;
    document_detail(resp.document)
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
    let request = GetDocumentTemplateVersionRequest {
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

#[tauri::command]
pub async fn get_document_output(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: String,
    version_number: i32,
) -> Result<tauri::ipc::Response, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let output = client.get_document_output(DocumentRevisionRequest {
        profile_name,
        document_id: positive_id(&document_id)?,
        expected_version_number: version_number,
    }).await.map_err(crate::commands::command_error)?;
    match output.format() {
        DocumentFormat::Typst => Ok(tauri::ipc::Response::new(output.content)),
        DocumentFormat::PlainText => {
            let text = std::str::from_utf8(&output.content).map_err(crate::commands::command_error)?;
            let json = serde_json::to_string(text).map_err(crate::commands::command_error)?;
            Ok(tauri::ipc::Response::new(json))
        }
        DocumentFormat::Unspecified => Err("Unknown document format".into()),
    }
}

// Resolve both inputs from the reviewed revision. The server rechecks that
// revision and its source records before committing the issue.
async fn issue_document(
    client: &mut crate::grpc::GrpcClient,
    revision: DocumentRevisionRequest,
    expected_closure: Option<common::proto::kompress::document_data::IssueClosure>,
) -> Result<(), String> {
    let draft = client.get_document_version(GetDocumentVersionRequest {
        profile_name: revision.profile_name.clone(),
        document_id: revision.document_id,
        version_number: revision.expected_version_number,
    }).await.map_err(crate::commands::command_error)?
        .document.filter(|doc| doc.document_id == revision.document_id
            && doc.version_number == revision.expected_version_number
            && doc.state() == DocumentState::Draft)
        .ok_or("The selected document draft is unavailable")?;
    let template = client.get_document_template_version(GetDocumentTemplateVersionRequest {
        profile_name: revision.profile_name.clone(),
        document_id: revision.document_id,
        version_number: revision.expected_version_number,
        template_version_id: draft.template_version_id,
    }).await.map_err(crate::commands::command_error)?
        .template_version.filter(|template| template.id == draft.template_version_id)
        .ok_or("The selected document template is unavailable")?;
    let pdf = match template.format() {
        DocumentFormat::Typst => Some(super::print::render_issue_pdf(
            draft.snapshot_id, template.id, template.source_code, draft.data_json,
        ).await?),
        DocumentFormat::PlainText => None,
        DocumentFormat::Unspecified => return Err("Unknown document format".into()),
    };
    client.finalize_document(FinalizeDocumentRequest {
        revision: Some(revision),
        pdf,
        expected_closure,
    }).await.map_err(crate::commands::command_error)?;
    Ok(())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentAction {
    RefreshDraft,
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
    apply_template_version_id: Option<String>,
    expected_closure: Option<common::proto::kompress::document_data::IssueClosure>,
) -> Result<serde_json::Value, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let request = DocumentRevisionRequest {
        profile_name,
        document_id: positive_id(&document_id)?,
        expected_version_number,
    };
    let response = match action {
        DocumentAction::RefreshDraft => client.refresh_document_draft(RefreshDocumentDraftRequest {
            revision: Some(request),
            apply_template_version_id: apply_template_version_id.as_deref().map(positive_id).transpose()?,
        }).await,
        DocumentAction::DiscardDraft => client.discard_document_draft(request).await,
        DocumentAction::Finalize => {
            issue_document(&mut client, request, expected_closure).await?;
            return document_detail(None);
        }
    }.map_err(crate::commands::command_error)?;
    document_detail(response.document)
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::document_data::{Document, SourceLink, SourcePath, SourceRecord};

    #[test]
    fn template_deletion_preserves_reviewed_table_ids_and_revisions() {
        let table = DocumentTemplateDeletionTable {
            table_definition_id: i64::MAX,
            schema_id: 9_007_199_254_740_993,
            profile_name: "Year".into(),
            table_name: "Lines".into(),
            table_revision: 9_007_199_254_740_995,
            applied_template_version_id: 9_007_199_254_740_997,
        };
        let mut wire = document_json(&table).unwrap();
        let reviewed: ReviewedTemplateTable = serde_json::from_value(wire.clone()).unwrap();
        assert_eq!(DocumentTemplateDeletionTable::try_from(reviewed).unwrap(), table);
        wire["table_revision"] = serde_json::json!(0);
        assert!(serde_json::from_value::<ReviewedTemplateTable>(wire).is_err());
    }

    #[test]
    fn profile_deletion_review_preserves_exact_preview_snapshot_ids() {
        let review = common::proto::kompress::document_data::ReviewDocumentTemplateDeletionResponse {
            preview_snapshot_ids: vec![9_007_199_254_740_993, i64::MAX],
            ..Default::default()
        };
        let wire = document_json(&review).unwrap();
        let ids: Vec<String> = serde_json::from_value(wire["preview_snapshot_ids"].clone()).unwrap();
        assert_eq!(ids.iter().map(|id| positive_id(id).unwrap()).collect::<Vec<_>>(), review.preview_snapshot_ids);
    }

    #[test]
    fn retained_table_review_preserves_attachment_ids_paths_and_data_warning() {
        for parent_link_column_id in [None, Some(i64::MAX)] {
            let table = DocumentTemplateRetainedTable {
                table_definition_id: 9_007_199_254_740_993,
                schema_id: 42,
                profile_name: "global".into(),
                table_name: "Orders".into(),
                table_revision: 4,
                applied_template_version_id: 31,
                attachment_id: 9_007_199_254_740_995,
                attachment_profile_name: "Year".into(),
                has_rows: parent_link_column_id.is_none(),
                attachment_schema_id: 9_007_199_254_740_997,
                collection_path: if parent_link_column_id.is_some() { "orders".into() } else { String::new() },
                parent_link_column_id,
            };
            let mut wire = document_json(&table).unwrap();
            let reviewed: ReviewedRetainedTable = serde_json::from_value(wire.clone()).unwrap();
            assert_eq!(DocumentTemplateRetainedTable::try_from(reviewed).unwrap(), table);
            wire["has_rows"] = serde_json::Value::Null;
            assert!(serde_json::from_value::<ReviewedRetainedTable>(wire).is_err());
        }
    }

    #[test]
    fn document_sources_keep_global_ownership_and_exact_ids() {
        let source = SourceRecord {
            profile_name: "global".into(),
            table_name: "adresar".into(),
            table_def_id: 9_007_199_254_740_993,
            record_id: i64::MAX,
            row_version: Some(23),
            via: Some(SourcePath {
                origin_index: 0,
                links: vec![SourceLink { column_id: i64::MAX, column_name: "Customer".into() }],
                position_version: 9_007_199_254_740_995,
                movement_digest: vec![7; 32],
            }),
        };
        let response = document_json(Document {
            source_records: vec![source.clone()],
            ..Default::default()
        }).unwrap();
        let wire = response["source_records"][0].clone();
        assert_eq!(wire["record_id"], i64::MAX.to_string());
        assert_eq!(wire["row_version"], "23");
        assert_eq!(wire["via"]["origin_index"], 0);
        assert_eq!(wire["via"]["links"][0]["column_id"], i64::MAX.to_string());
        assert_eq!(wire["via"]["position_version"], "9007199254740995");
        assert_eq!(wire["profile_name"], source.profile_name);
        assert_eq!(wire["table_def_id"], source.table_def_id.to_string());
        assert_eq!(positive_id(wire["record_id"].as_str().unwrap()).unwrap(), source.record_id);
        assert!(positive_id("0").is_err());
    }
}
