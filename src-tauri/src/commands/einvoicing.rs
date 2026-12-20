//! Electronic invoices: formats, channels, checks, deliveries and received
//! documents.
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

// Document IDs cross the webview boundary as decimal strings, including in delivery history.
fn invoice_request<T: serde::de::DeserializeOwned>(mut payload: serde_json::Value) -> Result<T, String> {
    if let Some(revision) = payload.get_mut("document_revision").filter(|value| !value.is_null()) {
        let id = revision.get_mut("document_id").ok_or("Missing document ID")?;
        *id = positive_id(id.as_str().ok_or("Expected a document ID string")?)?.into();
    }
    serde_json::from_value(payload).map_err(command_error)
}

#[tauri::command]
pub async fn einvoicing_check(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<api::CheckDocumentResponse, String> {
    let payload: api::CheckDocumentRequest = invoice_request(payload)?;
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
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let payload: api::SendDocumentRequest = invoice_request(payload)?;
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
    payload: api::ListDeliveriesRequest,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service
        .list_deliveries(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_archive_delivery(
    state: State<'_, AppState>,
    profile_name: String,
    delivery_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::ArchiveDeliveryRequest { profile_name, delivery_id: positive_id(&delivery_id)? };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.archive_delivery(request).await.map_err(command_error)?.into_inner())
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
    json_with_string_ids(service
        .get_received_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_refresh_received(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    xml_sha256: String,
    snapshot_sha256: String,
) -> Result<serde_json::Value, String> {
    let payload = api::RefreshReceivedDocumentRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256,
        snapshot_sha256,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.refresh_received_document(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_decide_received(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    xml_sha256: String,
    snapshot_sha256: String,
    decision: i32,
    reason: String,
    acknowledge_vat_rounding: bool,
    acknowledge_calculation_warning: bool,
    acknowledge_payment_change: bool,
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
    let payload = api::DecideReceivedDocumentRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256,
        snapshot_sha256,
        decision: decision as i32,
        reason,
        acknowledge_vat_rounding,
        acknowledge_calculation_warning,
        acknowledge_payment_change,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.decide_received_document(request).await.map_err(command_error)?.into_inner())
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
    target: ReceivedTarget,
    xml_sha256: String,
    snapshot_sha256: String,
    journal: ReceivedJournal,
    acknowledge_vat_rounding: bool,
    acknowledge_calculation_warning: bool,
) -> Result<api::CreateReceivedJournalRequest, String> {
    Ok(api::CreateReceivedJournalRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
        xml_sha256,
        snapshot_sha256,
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
    target: ReceivedTarget,
    xml_sha256: String,
    snapshot_sha256: String,
    journal: ReceivedJournal,
) -> Result<api::ReceivedJournalPreview, String> {
    let payload = journal_request(target, xml_sha256, snapshot_sha256, journal, false, false)?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.preview_received_journal(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_create_received_journal(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    xml_sha256: String,
    snapshot_sha256: String,
    journal: ReceivedJournal,
    acknowledge_vat_rounding: bool,
    acknowledge_calculation_warning: bool,
) -> Result<serde_json::Value, String> {
    let payload = journal_request(target, xml_sha256, snapshot_sha256, journal,
        acknowledge_vat_rounding, acknowledge_calculation_warning)?;
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(service.create_received_journal(request).await.map_err(command_error)?.into_inner())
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
    fn calculation_and_vat_acknowledgements_are_separate_from_conversion_and_draft_input() {
        let request = |vat, calculation| {
            let journal = serde_json::from_value(serde_json::json!({
                "journal_name": "Purchase", "accounting_date": "2026-03-20", "supplier_account": "321",
                "allocations": [], "conversion_review_sha256": "fx", "rounding_account": "",
                "acknowledge_vat_rounding": true, "acknowledge_calculation_warning": true,
            })).unwrap();
            let target = ReceivedTarget { profile_name: "test".into(), channel: "in".into(), id: i64::MAX.to_string() };
            journal_request(target, "xml".into(), "snapshot".into(), journal, vat, calculation).unwrap()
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
        assert_eq!(posting.conversion_review_sha256, "fx");
        assert_eq!(posting.id, i64::MAX);
    }

    #[test]
    fn invoice_revision_survives_the_webview_round_trip() {
        let wire = serde_json::json!({
            "profile_name": "A", "channel": "invoices", "record_id": 0,
            "document_revision": {
                "profile_name": "A", "document_id": i64::MAX.to_string(), "expected_version_number": 12,
            },
            "resend": false, "archive": false, "correction_review_sha256": "",
        });
        let send = invoice_request::<api::SendDocumentRequest>(wire.clone()).unwrap();
        assert!(send.correction_review_sha256.is_empty());
        let revision = send.document_revision.unwrap();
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
        let mut bad = wire;
        bad["document_revision"]["document_id"] = serde_json::json!(9007199254740992_i64);
        assert!(invoice_request::<api::CheckDocumentRequest>(bad).is_err());
    }
}
