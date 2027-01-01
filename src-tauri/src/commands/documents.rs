use crate::state::AppState;
use common::domain::{self, DocumentId, DocumentRevision, ReviewToken};
use common::proto::kompress::document_data::{
    DocumentDataChangeKind, DocumentFormat, DocumentPdf, DocumentRevisionRef, DocumentTemplateDeletionTable,
    DocumentTemplateRetainedTable, GetDocumentResponse, GetDocumentTemplateRevisionRequest,
    IssueDocumentRequest, RefreshDocumentDraftRequest, UndoDocumentTemplateChangeRequest,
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

/// One exact revision of a document, as the request names it.
pub(super) fn revision_ref(profile_name: String, document_id: DocumentId, revision: DocumentRevision) -> DocumentRevisionRef {
    domain::DocumentRevisionRef { profile_name, document_id, revision }.into()
}

pub(super) fn positive_id(value: &str) -> Result<i64, String> {
    value.trim().parse::<i64>().ok().filter(|id| *id > 0)
        .ok_or_else(|| format!("Invalid document source or template ID: {value}"))
}

/// A document response. The page reads its text layout and its template format in the form
/// the template editor uses, everything else crosses as the contract has it.
pub(super) fn document_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn readable(value: &mut serde_json::Value) -> Result<(), String> {
        match value {
            serde_json::Value::Object(object) => {
                for (name, item) in object.iter_mut() {
                    if name == "pdf_layout" && !item.is_null() {
                        let proto: common::proto::kompress::document_data::TextPdfLayout =
                            crate::wire::from_json(item.clone())?;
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
                    } else {
                        readable(item)?;
                    }
                }
            }
            serde_json::Value::Array(items) => {
                for item in items {
                    readable(item)?;
                }
            }
            _ => {}
        }
        Ok(())
    }
    let mut value = crate::wire::to_json(response)?;
    readable(&mut value)?;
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
    applied_template_revision_id: String,
    review_token: ReviewToken,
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
            applied_template_revision_id: positive_id(&table.applied_template_revision_id)?,
            review_token: table.review_token.into(),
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
    applied_template_revision_id: String,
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
            applied_template_revision_id: positive_id(&table.applied_template_revision_id)?,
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
    expected_template_revision_id: String,
    profile_name: Option<String>,
) -> Result<crate::wire::Wire<common::proto::kompress::document_data::ReviewDocumentTemplateDeletionResponse>, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let review = client.review_document_template_deletion(positive_id(&expected_template_revision_id)?, profile_name)
        .await.map_err(crate::commands::command_error)?;
    Ok(crate::wire::Wire(review))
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
    expected_template_revision_id: Option<String>,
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
        expected_template_revision_id: expected_template_revision_id.as_deref().map(positive_id).transpose()?,
    };
    client.save_profile_document_template(request).await.map_err(crate::commands::command_error)?;
    Ok(())
}

#[tauri::command]
pub async fn delete_profile_document_template(
    state: State<'_, AppState>,
    profile_name: String,
    expected_template_revision_id: String,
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
    client.delete_profile_document_template(profile_name, positive_id(&expected_template_revision_id)?, retained, previews)
        .await.map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    Ok(())
}

#[tauri::command]
pub async fn delete_document_template(
    state: State<'_, AppState>,
    expected_template_revision_id: String,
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
    client.delete_document_template(positive_id(&expected_template_revision_id)?, tables, retained)
        .await.map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    Ok(())
}

#[tauri::command]
pub async fn get_record_document(
    state: State<'_, AppState>,
    profile_name: String,
    template_name: String,
    expected_template_revision_id: String,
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
        expected_template_revision_id: positive_id(&expected_template_revision_id)?,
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
    source_profile_name: Option<String>,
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
        source_profile_name,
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
pub async fn get_document_revision(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: DocumentId,
    document_revision: DocumentRevision,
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
        .get_document_revision(revision_ref(profile_name, document_id, document_revision))
        .await
        .map_err(crate::commands::command_error)?;
    document_detail(resp.document)
}

#[tauri::command]
pub async fn get_document_template(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: DocumentId,
    template_revision_id: String,
    document_revision: DocumentRevision,
) -> Result<serde_json::Value, String> {
    let template_revision_id = template_revision_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid template revision ID: {template_revision_id}"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let request = GetDocumentTemplateRevisionRequest {
        template_revision_id,
        document_id: document_id.get(),
        profile_name,
        document_revision: document_revision.get(),
    };
    let resp = client
        .get_document_template_revision(request)
        .await
        .map_err(crate::commands::command_error)?;
    document_json(resp)
}

#[tauri::command]
pub async fn get_document_output(
    state: State<'_, AppState>,
    profile_name: String,
    document_id: DocumentId,
    document_revision: DocumentRevision,
) -> Result<tauri::ipc::Response, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let output = client.get_document_output(revision_ref(profile_name, document_id, document_revision))
        .await.map_err(crate::commands::command_error)?;
    match output.format() {
        DocumentFormat::Typst => super::print::document_file(None, DocumentPdf {
            content: output.content,
            renderer_version: output.pdf_renderer_version,
            ..Default::default()
        }),
        DocumentFormat::PlainText => {
            let text = std::str::from_utf8(&output.content).map_err(crate::commands::command_error)?;
            super::print::document_file(Some(text), output.printable_pdf.unwrap_or_default())
        }
        DocumentFormat::Unspecified => Err("Unknown document format".into()),
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentAction {
    RefreshDraft,
    UndoTemplateChange,
    Issue,
}

#[tauri::command]
pub async fn change_document_state(
    state: State<'_, AppState>,
    action: DocumentAction,
    profile_name: String,
    document_id: DocumentId,
    expected_revision: DocumentRevision,
    apply_template_revision_id: Option<String>,
    expected_closure: Option<common::proto::kompress::document_data::IssueClosure>,
) -> Result<serde_json::Value, String> {
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let expected_revision = Some(revision_ref(profile_name, document_id, expected_revision));
    let response = match action {
        DocumentAction::RefreshDraft => client.refresh_document_draft(RefreshDocumentDraftRequest {
            expected_revision,
            apply_template_revision_id: apply_template_revision_id.as_deref().map(positive_id).transpose()?,
        }).await,
        DocumentAction::UndoTemplateChange => {
            client.undo_document_template_change(UndoDocumentTemplateChangeRequest { expected_revision }).await
        }
        DocumentAction::Issue => {
            client.issue_document(IssueDocumentRequest {
                expected_revision,
                expected_closure,
            }).await.map_err(crate::commands::command_error)?;
            return document_detail(None);
        }
    }.map_err(crate::commands::command_error)?;
    document_detail(response.document)
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::document_data::{
        Document, DocumentDraft, IssuedDocumentVersion, SourceLink, SourcePath, SourceRecord,
    };

    #[test]
    fn an_exact_document_revision_is_read_and_named_the_same_way() {
        let page = |id: serde_json::Value, revision: serde_json::Value| -> Result<DocumentRevisionRef, serde_json::Error> {
            Ok(revision_ref("2026".into(), serde_json::from_value(id)?, serde_json::from_value(revision)?))
        };
        assert_eq!(page(i64::MAX.to_string().into(), 7.into()).unwrap(), DocumentRevisionRef {
            profile_name: "2026".into(), document_id: i64::MAX, document_revision: 7,
        });
        assert!(page(9_007_199_254_740_993_i64.into(), 7.into()).is_err(), "an ID is text");
        assert!(page("0".into(), 7.into()).is_err());
        assert!(page("9".into(), 0.into()).is_err(), "no document has revision 0");
        let action = |name: &str| serde_json::from_value::<DocumentAction>(name.into());
        assert!(matches!(action("undo_template_change"), Ok(DocumentAction::UndoTemplateChange)));
        assert!(action("discard_draft").is_err(), "a draft itself is never discarded");
    }

    #[test]
    fn issued_versions_and_the_draft_reach_the_page_as_two_things() {
        let document = document_json(Document {
            document_revision: 4,
            issued_versions: vec![IssuedDocumentVersion {
                document_version: 1, first_revision: 1, issued_revision: 3, template_version: Some(2),
            }],
            draft: Some(DocumentDraft { prospective_version: 2, first_revision: 4, document_revision: 4, draft_revision: 1 }),
            ..Default::default()
        }).unwrap();
        assert_eq!(document["document_revision"], 4);
        assert_eq!(document["issued_versions"], serde_json::json!([
            { "document_version": 1, "first_revision": 1, "issued_revision": 3, "template_version": 2 },
        ]));
        assert_eq!(document["draft"], serde_json::json!(
            { "prospective_version": 2, "first_revision": 4, "document_revision": 4, "draft_revision": 1 }
        ));
        assert!(document_json(Document::default()).unwrap()["draft"].is_null());
    }

    #[test]
    fn template_deletion_preserves_reviewed_table_ids_and_revisions() {
        let table = DocumentTemplateDeletionTable {
            table_definition_id: i64::MAX,
            schema_id: 9_007_199_254_740_993,
            profile_name: "Year".into(),
            table_name: "Lines".into(),
            table_revision: 9_007_199_254_740_995,
            applied_template_revision_id: 9_007_199_254_740_997,
            review_token: "reviewed Lines".into(),
        };
        let mut wire = crate::wire::to_json(&table).unwrap();
        let reviewed: ReviewedTemplateTable = serde_json::from_value(wire.clone()).unwrap();
        assert_eq!(DocumentTemplateDeletionTable::try_from(reviewed).unwrap(), table);
        // A script or a rule changes without the table revision, so the review has to come along.
        for token in ["".into(), serde_json::Value::Null] {
            let mut unreviewed = wire.clone();
            unreviewed["review_token"] = token;
            assert!(serde_json::from_value::<ReviewedTemplateTable>(unreviewed).is_err());
        }
        wire["table_revision"] = serde_json::json!(0);
        assert!(serde_json::from_value::<ReviewedTemplateTable>(wire).is_err());
    }

    #[test]
    fn profile_deletion_review_preserves_exact_preview_snapshot_ids() {
        let review = common::proto::kompress::document_data::ReviewDocumentTemplateDeletionResponse {
            preview_snapshot_ids: vec![9_007_199_254_740_993, i64::MAX],
            ..Default::default()
        };
        let wire = crate::wire::to_json(&review).unwrap();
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
                applied_template_revision_id: 31,
                attachment_id: 9_007_199_254_740_995,
                attachment_profile_name: "Year".into(),
                has_rows: parent_link_column_id.is_none(),
                attachment_schema_id: 9_007_199_254_740_997,
                collection_path: if parent_link_column_id.is_some() { "orders".into() } else { String::new() },
                parent_link_column_id,
            };
            let mut wire = crate::wire::to_json(&table).unwrap();
            assert!(wire.get("review_token").is_none(), "a table that stays has nothing to review");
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
            member_index: Some(23),
            via: Some(SourcePath {
                origin_index: 0,
                links: vec![SourceLink { column_id: i64::MAX, column_name: "Customer".into() }],
                source_revision: 9_007_199_254_740_995,
                movement_digest: vec![7; 32],
            }),
        };
        let response = document_json(Document {
            source_records: vec![source.clone()],
            ..Default::default()
        }).unwrap();
        let wire = response["source_records"][0].clone();
        assert_eq!(wire["record_id"], i64::MAX.to_string());
        assert_eq!(wire["member_index"], 23);
        assert_eq!(wire["via"]["origin_index"], 0);
        assert_eq!(wire["via"]["links"][0]["column_id"], i64::MAX.to_string());
        assert_eq!(wire["via"]["source_revision"], "9007199254740995");
        assert_eq!(wire["profile_name"], source.profile_name);
        assert_eq!(wire["table_def_id"], source.table_def_id.to_string());
        assert_eq!(positive_id(wire["record_id"].as_str().unwrap()).unwrap(), source.record_id);
        assert!(positive_id("0").is_err());
    }
}
