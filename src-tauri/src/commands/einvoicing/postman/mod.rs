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
    let preference = api::PdfSource::try_from(preference).map_err(command_error)?;
    let payload = api::GetInvoicePdfRequest {
        profile_name: target.profile_name, channel: target.channel, document: Some(document),
        source: preference.into(),
    };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let file = service.get_invoice_pdf(request).await.map_err(command_error)?.into_inner();
    if file.pdf.len() > 16 * 1024 * 1024 || !file.pdf.starts_with(b"%PDF-")
        || file.source() == api::PdfSource::Unspecified
        // A kept copy also knows which one it is when any would do.
        || (preference != api::PdfSource::Auto && file.source() != preference)
    {
        return Err(serde_json::json!({ "i18n_key": "server-postman-pdf-unreadable" }).to_string());
    }
    // Binary IPC keeps a large file out of JSON. The first byte is its PdfSource.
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
    participant_id: String,
) -> Result<api::Participant, String> {
    let payload = api::LookupParticipantRequest { account: Some(account.account()?), participant_id };
    let (mut service, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(service.lookup_participant(request).await.map_err(command_error)?.into_inner())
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

/// The formats an invoice may carry. The extension comes from here and never
/// from the supplier's file name, so a received file cannot start a program.
#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InvoiceFile {
    Pdf,
    Png,
    Jpg,
    Csv,
    Xlsx,
    Ods,
}

impl InvoiceFile {
    fn extension(self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
            Self::Png => "png",
            Self::Jpg => "jpg",
            Self::Csv => "csv",
            Self::Xlsx => "xlsx",
            Self::Ods => "ods",
        }
    }
}

/// Opens a file from a received invoice in the person's own program.
#[tauri::command]
#[allow(deprecated)]
pub async fn einvoicing_open_file(
    app: tauri::AppHandle,
    kind: InvoiceFile,
    content: String,
) -> Result<(), String> {
    use std::io::Write;
    use tauri_plugin_shell::ShellExt;
    let bytes = data_encoding::BASE64.decode(content.as_bytes())
        .map_err(|_| serde_json::json!({ "i18n_key": "postman-file-unreadable" }).to_string())?;
    let path = std::env::temp_dir().join(format!("kompress-{}.{}", uuid::Uuid::new_v4(), kind.extension()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(&path).and_then(|mut file| file.write_all(&bytes)).map_err(command_error)?;
    app.shell().open(path.to_string_lossy(), None).map_err(command_error)
}
