//! Electronic invoices: formats, channels, checks, deliveries and received
//! documents.
pub mod answers;
pub mod local_validation;
pub mod postman;

use common::proto::kompress::einvoicing::{self as api, einvoicing_client::EinvoicingClient};
use api::ProviderEnvironment;
use prost::Message;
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

// Binary metadata on PutChannel and ListChannels. Keep both ends of this contract together.
#[derive(Clone, Copy, Debug, PartialEq, Eq, prost::Enumeration)]
#[repr(i32)]
pub(super) enum Change {
    Connect = 1,
    UseAgain = 2,
    Rename = 3,
    ChangeKey = 4,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, prost::Enumeration)]
#[repr(i32)]
pub(super) enum Waiting {
    Fetch = 1,
    SwitchAnyway = 2,
}

#[derive(Clone, PartialEq, Message)]
pub(super) struct Selection {
    #[prost(enumeration = "Change", tag = "1")]
    pub change: i32,
    #[prost(int64, tag = "2")]
    pub target: i64,
    #[prost(int64, repeated, tag = "3")]
    pub expected: Vec<i64>,
    #[prost(enumeration = "Waiting", tag = "4")]
    pub waiting: i32,
}

#[derive(Clone, PartialEq, Message, serde::Serialize)]
struct Account {
    #[prost(string, tag = "1")]
    pub id: String,
    #[prost(enumeration = "ProviderEnvironment", tag = "2")]
    pub environment: i32,
    #[prost(string, tag = "3")]
    pub first_document: String,
    #[prost(string, tag = "4")]
    pub until: String,
    #[prost(int64, optional, tag = "5")]
    pub sent: Option<i64>,
    #[prost(int64, optional, tag = "6")]
    pub received: Option<i64>,
}

#[derive(serde::Serialize)]
pub struct ListedChannel {
    #[serde(flatten)]
    channel: api::Channel,
    account: Account,
}

#[tauri::command]
pub async fn einvoicing_list_channels(
    state: State<'_, AppState>,
    payload: api::ListChannelsRequest,
    history: bool,
) -> Result<Vec<ListedChannel>, String> {
    let (mut service, token) = service(&state)?;
    let mut request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    if history {
        request.metadata_mut().insert("kompress-postman-history", tonic::metadata::MetadataValue::from_static("1"));
    }
    let response = service.list_channels(request).await.map_err(command_error)?;
    let accounts = response.metadata().get_all_bin("kompress-account-bin").iter()
        .map(|value| Account::decode(value.to_bytes().map_err(command_error)?).map_err(command_error))
        .collect::<Result<Vec<_>, String>>()?;
    let channels = response.into_inner().channels;
    if accounts.len() != channels.len() {
        return Err("Missing digital postman details".into());
    }
    Ok(channels.into_iter().zip(accounts).map(|(channel, account)| ListedChannel { channel, account }).collect())
}

#[derive(serde::Serialize)]
#[serde(tag = "state")]
pub enum SavedChannel {
    Saved { channel: api::Channel, result: Option<api::TestChannelResponse> },
    Waiting,
    Participant,
    Rejected { reason: String },
}

#[tauri::command]
pub async fn einvoicing_put_channel(
    state: State<'_, AppState>,
    payload: api::PutChannelRequest,
    change: i32,
    target: Option<String>,
    expected: Vec<String>,
    waiting: i32,
) -> Result<SavedChannel, String> {
    let (mut service, token) = service(&state)?;
    let mut request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let selection = Selection {
        change: Change::try_from(change).map_err(command_error)? as i32,
        target: target.as_deref().map(positive_id).transpose()?.unwrap_or_default(),
        expected: expected.iter().map(|id| positive_id(id)).collect::<Result<_, _>>()?,
        waiting: Waiting::try_from(waiting).map_err(command_error)? as i32,
    };
    request.metadata_mut().insert_bin("kompress-selection-bin",
        tonic::metadata::MetadataValue::from_bytes(&selection.encode_to_vec()));
    let response = match service.put_channel(request).await {
        Err(status) if status.metadata().contains_key("kompress-inbox-pending") => return Ok(SavedChannel::Waiting),
        Err(status) if status.metadata().contains_key("kompress-participant-required") => return Ok(SavedChannel::Participant),
        Err(status) if status.code() == tonic::Code::FailedPrecondition => {
            return Ok(SavedChannel::Rejected { reason: status.message().into() });
        }
        result => result.map_err(command_error)?,
    };
    let result = response.metadata().get_bin("kompress-channel-test-bin")
        .map(|value| {
            let bytes = value.to_bytes().map_err(command_error)?;
            api::TestChannelResponse::decode(bytes).map_err(command_error)
        })
        .transpose()?;
    Ok(SavedChannel::Saved { channel: response.into_inner(), result })
}

#[tauri::command]
pub async fn einvoicing_check(
    state: State<'_, AppState>,
    payload: api::CheckDocumentRequest,
) -> Result<api::CheckDocumentResponse, String> {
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
    payload: api::SendDocumentRequest,
) -> Result<serde_json::Value, String> {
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
    before_id: String,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let mut request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    if before_id != "0" {
        let cursor = positive_id(&before_id)?.to_string().parse().map_err(command_error)?;
        request.metadata_mut().insert("kompress-before-delivery", cursor);
    }
    let response = service.list_deliveries(request).await.map_err(command_error)?;
    let next = response.metadata().get("kompress-next-delivery")
        .map(|value| positive_id(value.to_str().map_err(command_error)?))
        .transpose()?.unwrap_or_default();
    let mut page = json_with_string_ids(response.into_inner())?;
    page["next_before_id"] = next.to_string().into();
    Ok(page)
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
    delivery_id: String,
    kind: i32,
    operation_id: String,
) -> Result<serde_json::Value, String> {
    let payload = api::CreateInvoiceDraftRequest {
        profile_name,
        delivery_id: positive_id(&delivery_id)?,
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

#[derive(serde::Deserialize)]
pub enum DocumentSource {
    Inbox,
    Delivery,
}

#[tauri::command]
pub async fn einvoicing_get_received(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    source: DocumentSource,
) -> Result<serde_json::Value, String> {
    let payload = api::GetReceivedDocumentRequest {
        profile_name: target.profile_name,
        channel: target.channel,
        id: positive_id(&target.id)?,
    };
    let (mut service, token) = service(&state)?;
    let mut request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    if matches!(source, DocumentSource::Delivery) {
        request.metadata_mut().insert("kompress-delivery-xml", tonic::metadata::MetadataValue::from_static("1"));
    }
    json_with_string_ids(service
        .get_received_document(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_import_again(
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
        .import_received_again(request)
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
