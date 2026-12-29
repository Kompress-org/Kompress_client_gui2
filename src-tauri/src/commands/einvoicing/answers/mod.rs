use super::{AppState, ReceivedTarget, State, api, command_error, service};

#[tauri::command]
pub async fn einvoicing_get_answers(
    state: State<'_, AppState>,
    target: ReceivedTarget,
) -> Result<api::InvoiceAnswers, String> {
    let (mut client, token) = service(&state)?;
    let request =
        kompress_app::transport::authenticated_request(token.as_deref(), target.proto()?)
            .map_err(command_error)?;
    Ok(client
        .get_invoice_answers(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_send_answer(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    revision: String,
    answer: api::InvoiceAnswer,
    notify_supplier: bool,
    approval_note: String,
) -> Result<api::InvoiceAnswers, String> {
    let (mut client, token) = service(&state)?;
    let payload = api::SendInvoiceAnswerRequest {
        document: Some(target.proto()?),
        revision,
        answer: Some(answer),
        notify_supplier,
        approval_note,
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(client
        .send_invoice_answer(request)
        .await
        .map_err(command_error)?
        .into_inner())
}

#[tauri::command]
pub async fn einvoicing_resolve_answer(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    revision: String,
    finding: i32,
) -> Result<api::InvoiceAnswers, String> {
    let (mut client, token) = service(&state)?;
    let payload = api::ResolveInvoiceAnswerRequest {
        document: Some(target.proto()?),
        revision,
        finding: api::InvoiceAnswerFinding::try_from(finding)
            .map_err(command_error)?
            .into(),
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(client
        .resolve_invoice_answer(request)
        .await
        .map_err(command_error)?
        .into_inner())
}
