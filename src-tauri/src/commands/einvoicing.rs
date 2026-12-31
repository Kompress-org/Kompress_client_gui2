//! Electronic invoices: formats, channels, manual issuance, deliveries and received
//! documents.
pub mod answers;
pub mod checklist;
pub mod local_validation;
pub mod postman;
pub mod printed;
pub mod record_documents;

use common::proto::kompress::einvoicing::{self as api, einvoicing_client::EinvoicingClient};
use tauri::State;

use crate::{commands::command_error, state::AppState};
use super::accounting::json_with_string_ids;
use super::documents::positive_id;

fn service(
    state: &State<'_, AppState>,
) -> Result<(EinvoicingClient<tonic::transport::Channel>, Option<String>), String> {
    let client = state
        .grpc
        .lock()
        .map_err(|_| "Connection lock unavailable".to_string())?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    let service = EinvoicingClient::new(client.channel.clone())
        .max_decoding_message_size(110 * 1024 * 1024)
        .max_encoding_message_size(110 * 1024 * 1024);
    Ok((service, client.auth_token.clone()))
}

#[tauri::command]
pub async fn einvoicing_list_formats(
    state: State<'_, AppState>,
    payload: api::ListFormatsRequest,
) -> Result<api::ListFormatsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_formats(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_channels(
    state: State<'_, AppState>,
    payload: api::ListChannelsRequest,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let channels = service.list_channels(request).await.map_err(command_error)?.into_inner().channels;
    if channels.iter().any(|entry| entry.channel.is_none() || entry.account.is_none()) {
        return Err(serde_json::json!({ "i18n_key": "postman-changed" }).to_string());
    }
    json_with_string_ids(channels)
}

fn selection_options(change: i32, waiting: i32) -> Result<(api::ChannelChange, api::WaitingPolicy), String> {
    let invalid = || serde_json::json!({ "i18n_key": "postman-invalid-selection" }).to_string();
    let change = api::ChannelChange::try_from(change).map_err(|_| invalid())?;
    if change == api::ChannelChange::Unspecified {
        return Err(invalid());
    }
    let waiting = api::WaitingPolicy::try_from(waiting).map_err(|_| invalid())?;
    if waiting == api::WaitingPolicy::Unspecified {
        return Err(invalid());
    }
    Ok((change, waiting))
}

#[test]
fn postman_options_reject_missing_and_unknown_values_before_sending() {
    for invalid in [0, -1, 99] {
        assert!(selection_options(invalid, 1).is_err());
        assert!(selection_options(1, invalid).is_err());
    }
    assert_eq!(selection_options(3, 1).unwrap(), (api::ChannelChange::Rename, api::WaitingPolicy::Fetch));
}

#[tauri::command]
pub async fn einvoicing_put_channel(
    state: State<'_, AppState>,
    channel: api::Channel,
    change: i32,
    target: Option<String>,
    expected: Vec<String>,
    waiting: i32,
) -> Result<api::put_channel_response::Outcome, String> {
    use api::put_channel_response::Outcome;
    let (change, waiting) = selection_options(change, waiting)?;
    let selection = api::ChannelSelection {
        change: change.into(),
        target_id: target.as_deref().map(positive_id).transpose()?.unwrap_or_default(),
        expected_active_ids: expected.iter().map(|id| positive_id(id)).collect::<Result<_, _>>()?,
        waiting: waiting.into(),
    };
    let payload = api::PutChannelRequest { channel: Some(channel), selection: Some(selection) };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    match service.put_channel(request).await.map_err(command_error)?.into_inner().outcome {
        None | Some(Outcome::Saved(api::SavedChannel { channel: None, .. })) => {
            Err(serde_json::json!({ "i18n_key": "postman-changed" }).to_string())
        }
        Some(outcome) => Ok(outcome),
    }
}

#[tauri::command]
pub async fn einvoicing_list_prepared(
    state: State<'_, AppState>,
    profile_name: String,
    before_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ListPreparedInvoicesRequest {
        profile_name,
        before_id: if before_id == "0" { 0 } else { positive_id(&before_id)? },
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.list_prepared_invoices(request).await.map_err(command_error)?.into_inner())
}

// A single reply can carry the full XML alongside the PDF.
const INVOICE_FILES_LIMIT: usize = 160 * 1024 * 1024;

#[tauri::command]
pub async fn einvoicing_preview_outgoing(
    state: State<'_, AppState>,
    profile_name: String,
    record_id: String,
    template: Option<printed::TemplateChoice>,
    standard_language: Option<i32>,
) -> Result<tauri::ipc::Response, String> {
    let payload = api::PreviewOutgoingInvoiceRequest {
        profile_name,
        record_id: positive_id(&record_id)?,
        template: template.map(printed::TemplateChoice::proto).transpose()?,
        standard_language: record_documents::standard_language(standard_language)?.into(),
    };
    let (service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let mut preview = service
        .max_decoding_message_size(INVOICE_FILES_LIMIT)
        .preview_outgoing_invoice(request)
        .await
        .map_err(command_error)?
        .into_inner();
    let pdf = std::mem::take(&mut preview.pdf);
    Ok(tauri::ipc::Response::new(invoice_files_response(preview, pdf)?))
}

#[tauri::command]
pub async fn einvoicing_issue_outgoing(
    state: State<'_, AppState>,
    profile_name: String,
    record_id: String,
    template: Option<printed::TemplateChoice>,
    standard_language: Option<i32>,
    review_sha256: String,
    confirm_missing_file: bool,
    accept_validation_errors: bool,
) -> Result<serde_json::Value, String> {
    let payload = api::IssueOutgoingInvoiceRequest {
        profile_name,
        record_id: positive_id(&record_id)?,
        template: template.map(printed::TemplateChoice::proto).transpose()?,
        standard_language: record_documents::standard_language(standard_language)?.into(),
        review_sha256,
        confirm_missing_file,
        accept_validation_errors,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.issue_outgoing_invoice(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_issued(
    state: State<'_, AppState>,
    profile_name: String,
    before_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ListIssuedInvoicesRequest {
        profile_name,
        before_id: if before_id == "0" { 0 } else { positive_id(&before_id)? },
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.list_issued_invoices(request).await.map_err(command_error)?.into_inner())
}

fn issued_invoice_request(
    profile_name: String,
    issue_id: &str,
    template: Option<printed::TemplateChoice>,
) -> Result<api::IssuedInvoiceRequest, String> {
    Ok(api::IssuedInvoiceRequest {
        profile_name,
        issue_id: positive_id(issue_id)?,
        template: template.map(printed::TemplateChoice::proto).transpose()?,
    })
}

// Keep preview and archived PDFs out of serde_json::Value. Compact JSON escapes
// newlines in the metadata, so its first LF separates it from the original bytes.
fn invoice_files_response(files: impl serde::Serialize, pdf: Vec<u8>) -> Result<Vec<u8>, String> {
    let mut buffer = serde_json::to_vec(&json_with_string_ids(files)?).map_err(command_error)?;
    buffer.push(b'\n');
    buffer.extend_from_slice(&pdf);
    Ok(buffer)
}

#[tauri::command]
pub async fn einvoicing_get_issued(
    state: State<'_, AppState>,
    profile_name: String,
    issue_id: String,
    template: Option<printed::TemplateChoice>,
) -> Result<tauri::ipc::Response, String> {
    let payload = issued_invoice_request(profile_name, &issue_id, template)?;
    let (service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let mut files = service
        .max_decoding_message_size(INVOICE_FILES_LIMIT)
        .get_issued_invoice(request)
        .await
        .map_err(command_error)?
        .into_inner();
    let pdf = std::mem::take(&mut files.pdf);
    Ok(tauri::ipc::Response::new(invoice_files_response(files, pdf)?))
}

#[tauri::command]
pub async fn einvoicing_mark_sent(
    state: State<'_, AppState>,
    profile_name: String,
    issue_id: String,
) -> Result<serde_json::Value, String> {
    let payload = issued_invoice_request(profile_name, &issue_id, None)?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.mark_invoice_sent(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_deliveries(
    state: State<'_, AppState>,
    profile_name: String,
    channel: String,
    before_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ListDeliveriesRequest {
        profile_name, channel, record_id: 0,
        before_id: if before_id == "0" { 0 } else { positive_id(&before_id)? },
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.list_deliveries(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_reconcile_delivery(
    state: State<'_, AppState>,
    mut payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let id = payload.get_mut("delivery_id").ok_or("Missing delivery ID")?;
    *id = positive_id(id.as_str().ok_or("Expected a delivery ID string")?)?.into();
    let payload: api::ReconcileDeliveryRequest = serde_json::from_value(payload).map_err(command_error)?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.reconcile_delivery(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_presets(
    state: State<'_, AppState>,
    payload: api::ListPresetsRequest,
) -> Result<api::ListPresetsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_presets(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_test_channel(
    state: State<'_, AppState>,
    payload: api::TestChannelRequest,
) -> Result<api::TestChannelResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .test_channel(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_create_draft(
    state: State<'_, AppState>,
    profile_name: String,
    target: printed::InvoiceTarget,
    kind: i32,
    operation_id: String,
) -> Result<serde_json::Value, String> {
    let (delivery_id, record_id) = match target {
        printed::InvoiceTarget::Delivery(id) => (positive_id(&id)?, 0),
        printed::InvoiceTarget::Record(id) => (0, positive_id(&id)?),
    };
    let payload = api::CreateInvoiceDraftRequest {
        profile_name,
        delivery_id,
        record_id,
        kind,
        operation_id,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.create_invoice_draft(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_receive(
    state: State<'_, AppState>,
    payload: api::ReceiveDocumentsRequest,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .receive_documents(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

/// The filter of the received list and the page of it to read.
#[derive(serde::Deserialize)]
pub struct ReceivedQuery {
    profile_name: String,
    channel: String,
    before_id: String,
    text: String,
    received_from: String,
    received_to: String,
    view: i32,
    year: String,
    #[serde(default)]
    page_size: i32,
}

impl ReceivedQuery {
    fn proto(self) -> Result<api::ListReceivedDocumentsRequest, String> {
        Ok(api::ListReceivedDocumentsRequest {
            profile_name: self.profile_name,
            channel: self.channel,
            page_size: self.page_size,
            before_id: if self.before_id == "0" { 0 } else { positive_id(&self.before_id)? },
            text: self.text,
            received_from: self.received_from,
            received_to: self.received_to,
            view: api::InboxView::try_from(self.view).map_err(command_error)?.into(),
            year: self.year,
        })
    }
}

#[tauri::command]
pub async fn einvoicing_list_received(
    state: State<'_, AppState>,
    query: ReceivedQuery,
) -> Result<serde_json::Value, String> {
    let payload = query.proto()?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .list_received_documents(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[derive(serde::Deserialize)]
pub struct ReceivedTarget {
    profile_name: String,
    channel: String,
    id: String,
}

impl ReceivedTarget {
    fn proto(self) -> Result<api::GetReceivedDocumentRequest, String> {
        Ok(api::GetReceivedDocumentRequest {
            profile_name: self.profile_name,
            channel: self.channel,
            id: positive_id(&self.id)?,
        })
    }
}

#[derive(serde::Deserialize)]
pub enum DocumentSource {
    Inbox,
    Delivery,
}

#[derive(serde::Deserialize)]
pub enum OriginalFile {
    Inbox,
    Delivery,
    Evidence,
}

#[tauri::command]
pub async fn einvoicing_get_received(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    source: OriginalFile,
) -> Result<String, String> {
    let id = positive_id(&target.id)?;
    let (mut service, token) = service(&state)?;
    match source {
        OriginalFile::Inbox | OriginalFile::Evidence => {
            let input = api::GetReceivedDocumentRequest {
                profile_name: target.profile_name, channel: target.channel, id,
            };
            let request = kompress_app::transport::authenticated_request(token.as_deref(), input)
                .map_err(command_error)?;
            let document = service.get_received_document(request).await.map_err(command_error)?.into_inner();
            Ok(if matches!(source, OriginalFile::Evidence) { document.evidence_json } else { document.xml })
        }
        OriginalFile::Delivery => {
            let input = api::GetDeliveryXmlRequest {
                profile_name: target.profile_name, channel: target.channel, delivery_id: id,
            };
            let request = kompress_app::transport::authenticated_request(token.as_deref(), input)
                .map_err(command_error)?;
            Ok(service.get_delivery_xml(request).await.map_err(command_error)?.into_inner().xml)
        }
    }
}

#[tauri::command]
pub async fn einvoicing_import_again(
    state: State<'_, AppState>,
    target: ReceivedTarget,
) -> Result<serde_json::Value, String> {
    let payload = target.proto()?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .import_received_again(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

/// Asks the postman once more for late warnings. This can take up to ten seconds.
#[tauri::command]
pub async fn einvoicing_recheck_received(
    state: State<'_, AppState>,
    target: ReceivedTarget,
) -> Result<serde_json::Value, String> {
    let payload = target.proto()?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .recheck_received_invoice(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_providers(
    state: State<'_, AppState>,
    payload: api::ListProvidersRequest,
) -> Result<api::ListProvidersResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_providers(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn issued_invoice_request_checks_issue_and_template_ids() {
        let template = |id: &str, format: i32| serde_json::from_value::<printed::TemplateChoice>(serde_json::json!({
            "profile_name": "year", "template_name": "Invoice", "template_version_id": id, "may_use": true, "format": format,
        })).unwrap();
        let request = issued_invoice_request(
            "global".into(), &i64::MAX.to_string(), Some(template("9007199254740993", 1)),
        ).unwrap();
        assert_eq!(request.issue_id, i64::MAX);
        let selected = request.template.unwrap();
        assert_eq!(selected.template_version_id, 9_007_199_254_740_993);
        assert_eq!(selected.format(), common::proto::kompress::document_data::DocumentFormat::Typst);
        let text = template("2", 2).proto().unwrap();
        assert_eq!(text.format(), common::proto::kompress::document_data::DocumentFormat::PlainText);
        for unknown in [0, -1, 99] {
            assert!(template("2", unknown).proto().is_err());
        }
        assert!(issued_invoice_request("global".into(), "1", None).unwrap().template.is_none());
        for invalid in ["0", "-1", "9223372036854775808"] {
            assert!(issued_invoice_request("global".into(), invalid, None).is_err());
            assert!(issued_invoice_request("global".into(), "1", Some(template(invalid, 2))).is_err());
        }
    }

    #[test]
    fn issued_files_keep_pdf_bytes_xml_and_nested_string_ids() {
        let buffer = invoice_files_response(api::IssuedInvoiceFiles {
            issue: Some(api::IssuedInvoice {
                id: i64::MAX,
                archive_id: i64::MAX - 1,
                invoice: Some(api::PreparedInvoice {
                    record_id: i64::MAX - 2,
                    ..Default::default()
                }),
                ..Default::default()
            }),
            templates: vec![api::InvoiceTemplate {
                template_version_id: i64::MAX - 3,
                ..Default::default()
            }],
            xml: "<Invoice>Žilina</Invoice>\r\n".into(),
            ..Default::default()
        }, vec![37, 80, 68, 70, 45, 0, 128, 255]).unwrap();
        let separator = buffer.iter().position(|byte| *byte == b'\n').unwrap();
        let files: serde_json::Value = serde_json::from_slice(&buffer[..separator]).unwrap();
        assert_eq!(files["issue"]["id"], i64::MAX.to_string());
        assert_eq!(files["issue"]["archive_id"], (i64::MAX - 1).to_string());
        assert_eq!(files["issue"]["invoice"]["record_id"], (i64::MAX - 2).to_string());
        assert_eq!(files["templates"][0]["template_version_id"], (i64::MAX - 3).to_string());
        assert_eq!(&buffer[separator + 1..], &[37, 80, 68, 70, 45, 0, 128, 255]);
        assert_eq!(files["xml"], "<Invoice>Žilina</Invoice>\r\n");
    }

    #[test]
    fn inbox_record_ids_survive_the_webview_round_trip() {
        let document = json_with_string_ids(api::ReceivedDocument {
            id: i64::MAX,
            record_id: Some(i64::MAX - 1),
            ..Default::default()
        }).unwrap();
        assert_eq!(document["id"], i64::MAX.to_string());
        assert_eq!(document["record_id"], (i64::MAX - 1).to_string());
    }

    #[test]
    fn received_query_keeps_the_filter_and_refuses_an_unknown_view() {
        let query = |view: i32, before_id: &str| serde_json::from_value::<ReceivedQuery>(serde_json::json!({
            "profile_name": "global", "channel": "", "before_id": before_id, "text": "zeleziarne",
            "received_from": "2026-12-01", "received_to": "", "view": view,
            "year": "rok_2026",
        })).unwrap().proto();
        let request = query(1, &i64::MAX.to_string()).unwrap();
        assert_eq!(request.view(), api::InboxView::NotFinished);
        assert_eq!((request.before_id, request.text.as_str(), request.received_from.as_str()), (i64::MAX, "zeleziarne", "2026-12-01"));
        assert_eq!(request.year, "rok_2026");
        assert_eq!(query(0, "0").unwrap().before_id, 0);
        assert!(query(99, "0").is_err() && query(0, "-1").is_err());
    }

    #[test]
    fn delivery_ids_cross_the_webview_as_strings() {
        let delivery = json_with_string_ids(api::Delivery {
            id: i64::MAX,
            archive_id: Some(i64::MAX),
            ..Default::default()
        }).unwrap();
        assert_eq!(delivery["id"], i64::MAX.to_string());
        assert_eq!(delivery["archive_id"], i64::MAX.to_string());
    }
}
