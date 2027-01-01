use super::{AppState, ReceivedTarget, State, Wire, api, command_error, service};

#[tauri::command]
pub async fn einvoicing_get_answers(
    state: State<'_, AppState>,
    target: ReceivedTarget,
) -> Result<Wire<api::InvoiceAnswers>, String> {
    let (mut client, token) = service(&state)?;
    let request =
        kompress_app::transport::authenticated_request(token.as_deref(), target.proto()?)
            .map_err(command_error)?;
    Ok(Wire(client
        .get_invoice_answers(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}

#[tauri::command]
pub async fn einvoicing_resolve_answer(
    state: State<'_, AppState>,
    target: ReceivedTarget,
    answer_token: String,
    finding: i32,
) -> Result<Wire<api::InvoiceAnswers>, String> {
    let (mut client, token) = service(&state)?;
    let payload = api::ResolveInvoiceAnswerRequest {
        document: Some(target.proto()?),
        answer_token,
        finding: api::InvoiceAnswerFinding::try_from(finding)
            .map_err(command_error)?
            .into(),
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(Wire(client
        .resolve_invoice_answer(request)
        .await
        .map_err(command_error)?
        .into_inner()))
}
