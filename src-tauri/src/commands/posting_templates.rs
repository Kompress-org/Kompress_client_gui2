use std::collections::HashMap;

use common::proto::kompress::posting_templates::{
    self as api, posting_templates_client::PostingTemplatesClient,
};
use tauri::State;

use crate::{commands::accounting::json_with_string_ids, commands::command_error, state::AppState};

fn service(
    state: &State<'_, AppState>,
) -> Result<
    (
        PostingTemplatesClient<tonic::transport::Channel>,
        Option<String>,
    ),
    String,
> {
    let client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_string())?;
    Ok((
        PostingTemplatesClient::new(client.channel.clone()),
        client.auth_token.clone(),
    ))
}

fn template_id(value: &str) -> Result<i64, String> {
    match value.parse::<i64>() {
        Ok(id) if id > 0 => Ok(id),
        _ => Err("invalid template id".to_string()),
    }
}

fn apply_request(
    profile_name: String,
    template_id: &str,
    document: String,
    date: String,
    inputs: HashMap<String, String>,
) -> Result<api::ApplyPostingTemplateRequest, String> {
    Ok(api::ApplyPostingTemplateRequest {
        profile_name,
        template_id: self::template_id(template_id)?,
        document,
        date,
        inputs,
    })
}

async fn normalize_inputs(
    service: &mut PostingTemplatesClient<tonic::transport::Channel>,
    token: Option<&str>,
    payload: &mut api::ApplyPostingTemplateRequest,
) -> Result<(), String> {
    let request = kompress_app::transport::authenticated_request(token, api::DescribePostingTemplateRequest {
        profile_name: payload.profile_name.clone(), template_id: payload.template_id,
    }).map_err(command_error)?;
    let description = service.describe_posting_template(request).await.map_err(command_error)?.into_inner();
    for input in description.inputs {
        let kind = api::PostingTemplateInputKind::try_from(input.kind).map_err(command_error)?;
        if kind == api::PostingTemplateInputKind::Account {
            if let Some(value) = payload.inputs.get_mut(&input.key).filter(|value| !value.is_empty()) {
                *value = super::accounting::normalize_account_number(value.clone())?;
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn describe_posting_template(
    state: State<'_, AppState>,
    profile_name: String,
    template_id: String,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let payload = api::DescribePostingTemplateRequest {
        profile_name,
        template_id: self::template_id(&template_id)?,
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .describe_posting_template(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn preview_posting_template(
    state: State<'_, AppState>,
    profile_name: String,
    template_id: String,
    document: String,
    date: String,
    inputs: HashMap<String, String>,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let mut payload = apply_request(profile_name, &template_id, document, date, inputs)?;
    normalize_inputs(&mut service, token.as_deref(), &mut payload).await?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    json_with_string_ids(
        service
            .preview_posting_template(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn apply_posting_template(
    state: State<'_, AppState>,
    profile_name: String,
    template_id: String,
    document: String,
    date: String,
    inputs: HashMap<String, String>,
    operation_id: String,
    operation_created_at: String,
) -> Result<serde_json::Value, String> {
    let (mut service, token) = service(&state)?;
    let mut payload = apply_request(profile_name, &template_id, document, date, inputs)?;
    normalize_inputs(&mut service, token.as_deref(), &mut payload).await?;
    let mut request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let operation = kompress_app::transport::PostOperation {
        idempotency_key: operation_id.parse().map_err(command_error)?,
        created_at: operation_created_at.parse().map_err(command_error)?,
    };
    operation
        .add_metadata(&mut request)
        .map_err(command_error)?;
    let response = service
        .apply_posting_template(request)
        .await
        .map_err(command_error)?
        .into_inner();
    let inserted: Vec<String> = response.inserted_ids.iter().map(i64::to_string).collect();
    let mut value = json_with_string_ids(response)?;
    value["inserted_ids"] = serde_json::json!(inserted);
    Ok(value)
}
