use super::{AppState, State, api, command_error, positive_id, service};

#[tauri::command]
pub async fn einvoicing_get_delivery_evidence(
    state: State<'_, AppState>,
    profile_name: String,
    delivery_id: String,
) -> Result<api::DeliveryEvidence, String> {
    let payload = api::GetDeliveryEvidenceRequest {
        profile_name,
        delivery_id: positive_id(&delivery_id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service
        .get_delivery_evidence(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_pdf(
    state: State<'_, AppState>,
    target: super::ReceivedTarget,
    source: super::DocumentSource,
    preference: i32,
) -> Result<tauri::ipc::Response, String> {
    use api::get_invoice_pdf_request::Document;
    let id = positive_id(&target.id)?;
    let document = match source {
        super::DocumentSource::Inbox => Document::InboxId(id),
        super::DocumentSource::Delivery => Document::DeliveryId(id),
    };
    let payload = api::GetInvoicePdfRequest {
        profile_name: target.profile_name, channel: target.channel, document: Some(document),
        source: api::PdfSource::try_from(preference).map_err(command_error)? as i32,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let file = service.get_invoice_pdf(request).await.map_err(command_error)?.into_inner();
    if file.pdf.len() > 16 * 1024 * 1024 || !file.pdf.starts_with(b"%PDF-")
        || !matches!(file.source(), api::PdfSource::Embedded | api::PdfSource::Generated)
    {
        return Err(serde_json::json!({ "i18n_key": "server-postman-pdf-unreadable" }).to_string());
    }
    // Binary IPC keeps a large file out of JSON. The first byte is the actual PdfSource.
    let mut buffer = Vec::with_capacity(file.pdf.len() + 1);
    buffer.push(file.source as u8);
    buffer.extend(file.pdf);
    Ok(tauri::ipc::Response::new(buffer))
}

#[derive(serde::Deserialize)]
pub struct AccountTarget {
    profile_name: String,
    channel: String,
    channel_id: String,
}

impl AccountTarget {
    fn account(self) -> Result<api::PostmanAccount, String> {
        Ok(api::PostmanAccount {
            profile_name: self.profile_name, channel: self.channel, channel_id: positive_id(&self.channel_id)?,
        })
    }
}

#[tauri::command]
pub async fn einvoicing_lookup(
    state: State<'_, AppState>,
    account: AccountTarget,
    target: api::lookup_participant_request::Target,
) -> Result<api::Participant, String> {
    let payload = api::LookupParticipantRequest { account: Some(account.account()?), target: Some(target) };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.lookup_participant(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_account_page(
    state: State<'_, AppState>,
    account: AccountTarget,
    section: i32,
) -> Result<api::AccountPage, String> {
    let payload = api::GetAccountPageRequest {
        account: Some(account.account()?),
        section: api::AccountSection::try_from(section).map_err(command_error)? as i32,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.get_account_page(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_set_threshold(
    state: State<'_, AppState>,
    account: AccountTarget,
    pct: u32,
) -> Result<(), String> {
    let payload = api::SetNotifyThresholdRequest { account: Some(account.account()?), pct: Some(pct) };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    service.set_notify_threshold(request).await.map_err(command_error)?;
    Ok(())
}

#[tauri::command]
pub async fn einvoicing_sandbox_invoice(
    state: State<'_, AppState>,
    account: AccountTarget,
    source: api::add_sandbox_invoice_request::Source,
) -> Result<api::SandboxReceipt, String> {
    let payload = api::AddSandboxInvoiceRequest { account: Some(account.account()?), source: Some(source) };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.add_sandbox_invoice(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn einvoicing_download_history(
    state: State<'_, AppState>,
    target: super::ReceivedTarget,
) -> Result<api::DownloadHistory, String> {
    let payload = api::GetReceivedDocumentRequest {
        profile_name: target.profile_name, channel: target.channel, id: positive_id(&target.id)?,
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.get_download_history(request).await.map_err(command_error)?.into_inner())
}
