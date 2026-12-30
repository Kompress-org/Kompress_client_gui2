use super::{
    AppState, Confirmation, Record, State, TablesDataClient, Value, authenticated_request,
    command_error, connection, json, parse_record_id, wire,
};

#[tauri::command]
pub async fn copy_issued_invoice(
    state: State<'_, AppState>,
    record: Record,
    revision: String,
    confirmation: Confirmation,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::CopyIssuedInvoiceRequest {
        record: Some(record.wire()?),
        expected_revision: parse_record_id(&revision)?,
        confirmation: Some(confirmation.into()),
    };
    let request =
        authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let copied = TablesDataClient::new(client.channel)
        .copy_issued_invoice(request)
        .await
        .map_err(command_error)?
        .into_inner();
    Ok(json!({
        "id": copied.new_id.to_string(),
        "revision": copied.row_revision.to_string(),
        "omitted": copied.omitted.into_iter().map(|group| json!({"table":group.table_name,"count":group.count})).collect::<Vec<_>>(),
    }))
}
