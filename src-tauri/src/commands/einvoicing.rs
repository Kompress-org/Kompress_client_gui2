//! Electronic invoices: formats, channels, checks, deliveries and received
//! documents.
pub mod local_validation;
pub mod postman;

use common::proto::kompress::document_data::DocumentRevisionRequest;
use common::proto::kompress::einvoicing::{self as api, einvoicing_client::EinvoicingClient};
use tauri::State;

use crate::{commands::command_error, state::AppState};
use super::accounting::{json_with_extra_string_ids, json_with_string_ids};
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
) -> Result<api::ListChannelsResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .list_channels(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_put_channel(
    state: State<'_, AppState>,
    payload: api::PutChannelRequest,
) -> Result<api::Channel, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .put_channel(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_delete_channel(
    state: State<'_, AppState>,
    payload: api::DeleteChannelRequest,
) -> Result<api::DeleteChannelResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .delete_channel(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[derive(serde::Deserialize)]
pub struct InvoiceTarget {
    profile_name: String,
    channel: String,
    document_revision: InvoiceRevision,
}

#[tauri::command]
pub async fn einvoicing_check(
    state: State<'_, AppState>,
    payload: InvoiceTarget,
) -> Result<api::CheckDocumentResponse, String> {
    let payload = api::CheckDocumentRequest {
        profile_name: payload.profile_name,
        channel: payload.channel,
        document_revision: Some(payload.document_revision.try_into()?),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .check_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_send(
    state: State<'_, AppState>,
    payload: InvoiceTarget,
) -> Result<serde_json::Value, String> {
    let payload = api::SendDocumentRequest {
        profile_name: payload.profile_name,
        channel: payload.channel,
        document_revision: Some(payload.document_revision.try_into()?),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .send_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_deliveries(
    state: State<'_, AppState>,
    profile_name: String,
    channel: String,
    record_id: Option<String>,
) -> Result<serde_json::Value, String> {
    let payload = api::ListDeliveriesRequest {
        profile_name,
        channel,
        record_id: record_id.as_deref().map(positive_id).transpose()?.unwrap_or(0),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .list_deliveries(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

// Document IDs cross the webview boundary as decimal strings, including in delivery history.
#[derive(serde::Deserialize)]
pub struct InvoiceRevision {
    profile_name: String,
    document_id: String,
    expected_version_number: i32,
}

impl TryFrom<InvoiceRevision> for DocumentRevisionRequest {
    type Error = String;

    fn try_from(revision: InvoiceRevision) -> Result<Self, String> {
        Ok(Self {
            profile_name: revision.profile_name,
            document_id: positive_id(&revision.document_id)?,
            expected_version_number: revision.expected_version_number,
        })
    }
}

#[tauri::command]
pub async fn einvoicing_list_invoice_sendings(
    state: State<'_, AppState>,
    profile_name: String,
    document_revisions: Vec<InvoiceRevision>,
) -> Result<serde_json::Value, String> {
    let payload = api::ListInvoiceSendingsRequest {
        profile_name,
        document_revisions: document_revisions.into_iter().map(TryInto::try_into).collect::<Result<_, _>>()?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.list_invoice_sendings(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_invoices_needing_action(
    state: State<'_, AppState>,
    profile_name: String,
    source_table_name: Option<String>,
    after: Option<InvoiceRevision>,
    page_size: u32,
) -> Result<serde_json::Value, String> {
    let payload = api::ListInvoicesNeedingActionRequest {
        profile_name,
        source_table_name,
        page_size,
        after: after.map(TryInto::try_into).transpose()?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    // The document's source versions are IDs as well.
    json_with_extra_string_ids(
        service.list_invoices_needing_action(request).await.map_err(command_error)?.into_inner(),
        &["row_version", "position_version"],
    )
}

#[tauri::command]
pub async fn einvoicing_create_credit_note(
    state: State<'_, AppState>,
    document_revision: InvoiceRevision,
) -> Result<serde_json::Value, String> {
    let payload = api::CreateCreditNoteRequest {
        document_revision: Some(document_revision.try_into()?),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.create_credit_note(request).await.map_err(command_error)?.into_inner())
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
pub async fn einvoicing_prepare_preset(
    state: State<'_, AppState>,
    payload: api::PreparePresetRequest,
) -> Result<api::PreparePresetResponse, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .prepare_preset(request)
        .await
        .map_err(command_error)?
        .into_inner())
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

// Review revisions and history cursors must round-trip exactly, like inbox IDs.
fn inbox_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    json_with_extra_string_ids(response, &["review_revision", "revision", "next_before_revision"])
}

#[tauri::command]
pub async fn einvoicing_receive(
    state: State<'_, AppState>,
    payload: api::ReceiveDocumentsRequest,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service
        .receive_documents(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_received(
    state: State<'_, AppState>,
    profile_name: String,
    channel: String,
    before_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ListReceivedDocumentsRequest {
        profile_name,
        channel,
        page_size: 0,
        before_id: if before_id == "0" { 0 } else { positive_id(&before_id)? },
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service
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

#[tauri::command]
pub async fn einvoicing_get_received(
    state: State<'_, AppState>,
    target: ReceivedTarget,
) -> Result<serde_json::Value, String> {
    let payload = api::GetReceivedDocumentRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service
        .get_received_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_list_received_history(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    before_revision: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ListReceivedHistoryRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        before_revision: if before_revision == "0" { 0 } else { positive_id(&before_revision)? },
        page_size: 20,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service.list_received_history(request).await.map_err(command_error)?.into_inner())
}

#[derive(serde::Deserialize)]
pub struct ReceivedReview {
    profile_name: String,
    channel: String,
    id: String,
    xml_sha256: String,
    snapshot_sha256: String,
    review_revision: String,
}

#[tauri::command]
pub async fn einvoicing_recheck_received(
    state: State<'_, AppState>,
    target: ReceivedReview,
) -> Result<serde_json::Value, String> {
    let payload = api::RecheckReceivedDocumentRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256: target.xml_sha256,
        snapshot_sha256: target.snapshot_sha256,
        review_revision: positive_id(&target.review_revision)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service.recheck_received_document(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_withdraw_received_decision(
    state: State<'_, AppState>,
    target: ReceivedReview,
    reason: String,
) -> Result<serde_json::Value, String> {
    let payload = api::WithdrawReceivedDecisionRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256: target.xml_sha256,
        snapshot_sha256: target.snapshot_sha256,
        review_revision: positive_id(&target.review_revision)?,
        reason,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service.withdraw_received_decision(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_close_received_without_posting(
    state: State<'_, AppState>,
    target: ReceivedReview,
    reason: String,
    confirm_no_impact: bool,
) -> Result<serde_json::Value, String> {
    let payload = api::CloseReceivedWithoutPostingRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256: target.xml_sha256,
        snapshot_sha256: target.snapshot_sha256,
        review_revision: positive_id(&target.review_revision)?,
        reason,
        confirm_no_impact,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service.close_received_without_posting(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_decide_received(
    state: State<'_, AppState>,
    target: ReceivedReview,
    decision: i32,
    reason: String,
    acknowledge_vat_rounding: bool,
    acknowledge_calculation_warning: bool,
    acknowledge_payment_change: bool,
    replaces_payment_correction_id: Option<String>,
) -> Result<serde_json::Value, String> {
    let decision = match api::ReceivedDecision::try_from(decision) {
        Ok(value @ (api::ReceivedDecision::Approve | api::ReceivedDecision::Reject)) => value,
        _ => return Err("Invalid invoice decision".into()),
    };
    if decision == api::ReceivedDecision::Reject
        && (acknowledge_vat_rounding || acknowledge_calculation_warning || acknowledge_payment_change)
    {
        return Err("A rejection cannot acknowledge invoice differences".into());
    }
    if replaces_payment_correction_id.is_some() && !acknowledge_payment_change {
        return Err("Confirm the payment changes before replacing the current instructions".into());
    }
    let payload = api::DecideReceivedDocumentRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256: target.xml_sha256,
        snapshot_sha256: target.snapshot_sha256,
        review_revision: positive_id(&target.review_revision)?,
        decision: decision as i32,
        reason,
        acknowledge_vat_rounding,
        acknowledge_calculation_warning,
        acknowledge_payment_change,
        replaces_payment_correction_id: replaces_payment_correction_id.as_deref().map(positive_id).transpose()?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service.decide_received_document(request).await.map_err(command_error)?.into_inner())
}

#[derive(serde::Deserialize)]
pub struct ReceivedJournal {
    journal_name: String,
    accounting_date: String,
    supplier_account: String,
    allocations: Vec<api::ReceivedAllocation>,
    conversion_options: Option<common::proto::kompress::common::CurrencyConversionOptions>,
    conversion_review_sha256: String,
    rounding_account: String,
}

fn journal_request(
    target: ReceivedReview,
    journal: ReceivedJournal,
    acknowledge_vat_rounding: bool,
    acknowledge_calculation_warning: bool,
) -> Result<api::CreateReceivedJournalRequest, String> {
    Ok(api::CreateReceivedJournalRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256: target.xml_sha256,
        snapshot_sha256: target.snapshot_sha256,
        review_revision: positive_id(&target.review_revision)?,
        journal_name: journal.journal_name,
        accounting_date: journal.accounting_date,
        supplier_account: journal.supplier_account,
        allocations: journal.allocations,
        conversion_options: journal.conversion_options,
        conversion_review_sha256: journal.conversion_review_sha256,
        rounding_account: journal.rounding_account,
        acknowledge_vat_rounding,
        acknowledge_calculation_warning,
    })
}

#[tauri::command]
pub async fn einvoicing_preview_received_journal(
    state: State<'_, AppState>,
    target: ReceivedReview,
    journal: ReceivedJournal,
) -> Result<api::ReceivedJournalPreview, String> {
    let payload = journal_request(target, journal, false, false)?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.preview_received_journal(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_create_received_journal(
    state: State<'_, AppState>,
    target: ReceivedReview,
    journal: ReceivedJournal,
    acknowledge_vat_rounding: bool,
    acknowledge_calculation_warning: bool,
) -> Result<serde_json::Value, String> {
    let payload = journal_request(target, journal,
        acknowledge_vat_rounding, acknowledge_calculation_warning)?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    inbox_json(service.create_received_journal(request).await.map_err(command_error)?.into_inner())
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
    fn inbox_revisions_and_cursors_survive_the_webview_round_trip() {
        let response = inbox_json(api::ListReceivedHistoryResponse {
            events: vec![api::ReceivedHistoryEvent {
                revision: i64::MAX,
                journal_id: Some(i64::MAX - 1),
                replaces_payment_correction_id: Some(i64::MAX - 2),
                ..Default::default()
            }],
            next_before_revision: i64::MAX,
        }).unwrap();
        assert_eq!(response["events"][0]["revision"], i64::MAX.to_string());
        assert_eq!(response["events"][0]["journal_id"], (i64::MAX - 1).to_string());
        assert_eq!(response["events"][0]["replaces_payment_correction_id"], (i64::MAX - 2).to_string());
        assert_eq!(response["next_before_revision"], i64::MAX.to_string());
        let document = inbox_json(api::ReceivedDocument {
            review_revision: i64::MAX,
            active_payment_correction_id: Some(i64::MAX),
            correction_original_id: Some(i64::MAX - 1),
            ..Default::default()
        }).unwrap();
        assert_eq!(document["active_payment_correction_id"], i64::MAX.to_string());
        assert_eq!(document["correction_original_id"], (i64::MAX - 1).to_string());
        assert_eq!(document["review_revision"], i64::MAX.to_string());
    }

    #[test]
    fn calculation_and_vat_acknowledgements_are_separate_from_conversion_and_draft_input() {
        let request = |vat, calculation| {
            let journal = serde_json::from_value(serde_json::json!({
                "journal_name": "Purchase", "accounting_date": "2026-03-20", "supplier_account": "321",
                "allocations": [], "conversion_review_sha256": "fx", "rounding_account": "",
                "acknowledge_vat_rounding": true, "acknowledge_calculation_warning": true,
            })).unwrap();
            let target = ReceivedReview {
                profile_name: "test".into(), channel: "in".into(), id: i64::MAX.to_string(),
                xml_sha256: "xml".into(), snapshot_sha256: "snapshot".into(),
                review_revision: (i64::MAX - 1).to_string(),
            };
            journal_request(target, journal, vat, calculation).unwrap()
        };
        assert!(!request(false, false).acknowledge_vat_rounding);
        assert!(!request(false, false).acknowledge_calculation_warning);
        assert!(!request(true, false).acknowledge_calculation_warning);
        assert!(!request(false, true).acknowledge_vat_rounding);
        let posting = request(true, true);
        assert!(posting.acknowledge_vat_rounding);
        assert!(posting.acknowledge_calculation_warning);
        assert_eq!(posting.snapshot_sha256, "snapshot");
        assert_eq!(posting.xml_sha256, "xml");
        assert_eq!(posting.review_revision, i64::MAX - 1);
        assert_eq!(posting.conversion_review_sha256, "fx");
        assert_eq!(posting.id, i64::MAX);
    }

    #[test]
    fn invoice_revision_survives_the_webview_round_trip() {
        let wire = serde_json::json!({
            "profile_name": "A", "channel": "invoices",
            "document_revision": {
                "profile_name": "A", "document_id": i64::MAX.to_string(), "expected_version_number": 12,
            },
        });
        let send: InvoiceTarget = serde_json::from_value(wire.clone()).unwrap();
        let revision = DocumentRevisionRequest::try_from(send.document_revision).unwrap();
        assert_eq!(revision.document_id, i64::MAX);
        assert_eq!(revision.expected_version_number, 12);
        let delivery = json_with_string_ids(api::Delivery {
            id: i64::MAX,
            archive_id: Some(i64::MAX),
            document_revision: Some(revision),
            ..Default::default()
        }).unwrap();
        assert_eq!(delivery["document_revision"], wire["document_revision"]);
        assert_eq!(delivery["id"], i64::MAX.to_string());
        assert_eq!(delivery["archive_id"], i64::MAX.to_string());
        let selected: InvoiceRevision = serde_json::from_value(wire["document_revision"].clone()).unwrap();
        let revision = DocumentRevisionRequest::try_from(selected).unwrap();
        let page = json_with_string_ids(api::ListInvoicesNeedingActionResponse {
            invoices: vec![api::InvoiceNeedingAction {
                sending: Some(api::InvoiceSending { delivery_id: Some(i64::MAX), ..Default::default() }),
                document: None,
            }],
            next: Some(revision),
        }).unwrap();
        assert_eq!(page["next"], wire["document_revision"]);
        assert_eq!(page["invoices"][0]["sending"]["delivery_id"], i64::MAX.to_string());
        let mut bad = wire;
        bad["document_revision"]["document_id"] = serde_json::json!(9007199254740992_i64);
        assert!(invoice_request::<api::CheckDocumentRequest>(bad).is_err());
    }
}
