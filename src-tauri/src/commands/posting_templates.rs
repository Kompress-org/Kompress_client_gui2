use std::collections::{BTreeMap, HashMap};

use common::domain::{PostingTemplateId, ReviewToken, Reviewed};
use common::proto::kompress::posting_templates::{
    self as api, posting_templates_client::PostingTemplatesClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState, wire::Wire};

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

/// The values a preview was made of and the token of the rows it showed. The page hands all of
/// it back to post them. The values are never read or normalized again in between, so a
/// template that changed meanwhile is refused, and a repeated operation stays the same request.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReviewedPosting {
    template_id: PostingTemplateId,
    document: String,
    date: String,
    inputs: BTreeMap<String, String>,
    review_token: ReviewToken,
}

impl ReviewedPosting {
    fn of(request: api::PreviewPostingTemplateRequest, preview: &api::PostingTemplatePreview) -> Result<Self, String> {
        let Reviewed { subject, token } = request.reviewed(preview).map_err(command_error)?;
        Ok(Self {
            template_id: subject.template_id.try_into().map_err(command_error::<common::domain::InvalidValue>)?,
            document: subject.document,
            date: subject.date,
            inputs: subject.inputs.into_iter().collect(),
            review_token: token,
        })
    }

    fn apply_request(self, profile_name: String) -> api::ApplyPostingTemplateRequest {
        let values = api::PreviewPostingTemplateRequest {
            profile_name,
            template_id: self.template_id.get(),
            document: self.document,
            date: self.date,
            inputs: self.inputs.into_iter().collect(),
        };
        Reviewed::new(values, self.review_token).into()
    }
}

/// What the template posts, with everything that goes back to post exactly this.
#[derive(serde::Serialize)]
pub struct PostingPreview {
    #[serde(flatten)]
    preview: Wire<api::PostingTemplatePreview>,
    reviewed: ReviewedPosting,
}

async fn normalize_inputs(
    service: &mut PostingTemplatesClient<tonic::transport::Channel>,
    token: Option<&str>,
    payload: &mut api::PreviewPostingTemplateRequest,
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
    template_id: PostingTemplateId,
) -> Result<Wire<api::PostingTemplateDescription>, String> {
    let (mut service, token) = service(&state)?;
    let payload = api::DescribePostingTemplateRequest {
        profile_name,
        template_id: template_id.get(),
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    Ok(Wire(
        service
            .describe_posting_template(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    ))
}

#[tauri::command]
pub async fn preview_posting_template(
    state: State<'_, AppState>,
    profile_name: String,
    template_id: PostingTemplateId,
    document: String,
    date: String,
    inputs: HashMap<String, String>,
) -> Result<PostingPreview, String> {
    let (mut service, token) = service(&state)?;
    let mut payload = api::PreviewPostingTemplateRequest {
        profile_name, template_id: template_id.get(), document, date, inputs,
    };
    normalize_inputs(&mut service, token.as_deref(), &mut payload).await?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload.clone())
        .map_err(command_error)?;
    let preview = service
        .preview_posting_template(request)
        .await
        .map_err(command_error)?
        .into_inner();
    let reviewed = ReviewedPosting::of(payload, &preview)?;
    Ok(PostingPreview { preview: Wire(preview), reviewed })
}

#[tauri::command]
pub async fn apply_posting_template(
    state: State<'_, AppState>,
    profile_name: String,
    reviewed: ReviewedPosting,
    operation_id: String,
    operation_created_at: String,
) -> Result<Wire<api::ApplyPostingTemplateResponse>, String> {
    let (mut service, token) = service(&state)?;
    let payload = reviewed.apply_request(profile_name);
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
    Ok(Wire(response))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const WIDE: i64 = 9_007_199_254_740_993;

    fn request() -> api::PreviewPostingTemplateRequest {
        api::PreviewPostingTemplateRequest {
            profile_name: "y2026".into(),
            template_id: WIDE,
            document: "FA1".into(),
            date: "2026-12-31".into(),
            inputs: [("suma".to_owned(), "10.50".to_owned()), ("ucet".to_owned(), "311001".to_owned())].into(),
        }
    }

    fn preview(template_id: i64, review_token: &str) -> api::PostingTemplatePreview {
        api::PostingTemplatePreview { template_id, review_token: review_token.into(), ..Default::default() }
    }

    /// The reviewed posting as the page holds it until the person confirms.
    fn on_the_page(reviewed: ReviewedPosting) -> serde_json::Value {
        serde_json::to_value(reviewed).unwrap()
    }

    #[test]
    fn the_posting_carries_exactly_what_its_preview_was_made_of() {
        let json = on_the_page(ReviewedPosting::of(request(), &preview(WIDE, "reviewed")).unwrap());
        assert_eq!(json, json!({
            "templateId": WIDE.to_string(), "document": "FA1", "date": "2026-12-31",
            "inputs": { "suma": "10.50", "ucet": "311001" }, "reviewToken": "reviewed",
        }));
        let reviewed: ReviewedPosting = serde_json::from_value(json).unwrap();
        // A retry after a lost answer is the same request, which the server recognizes.
        let first = reviewed.clone().apply_request("y2026".into());
        assert_eq!(first, reviewed.apply_request("y2026".into()));
        assert_eq!(first.review_token, "reviewed");
        assert_eq!((first.template_id, first.document, first.date, first.inputs),
            (WIDE, request().document, request().date, request().inputs));
    }

    #[test]
    fn a_changed_posting_has_another_review() {
        let of = |token: &str| on_the_page(ReviewedPosting::of(request(), &preview(WIDE, token)).unwrap());
        let (before, after) = (of("before"), of("after"));
        assert_ne!(before["reviewToken"], after["reviewToken"]);
        assert_eq!(before["inputs"], after["inputs"]);
    }

    #[test]
    fn nothing_is_posted_without_its_own_preview() {
        assert!(ReviewedPosting::of(request(), &preview(WIDE + 1, "reviewed")).is_err());
        assert!(ReviewedPosting::of(request(), &preview(WIDE, "")).is_err());
        let complete = on_the_page(ReviewedPosting::of(request(), &preview(WIDE, "reviewed")).unwrap());
        for (field, value) in [("reviewToken", json!("")), ("reviewToken", json!(null)), ("templateId", json!(WIDE)), ("other", json!("1"))] {
            let mut changed = complete.clone();
            changed[field] = value;
            assert!(serde_json::from_value::<ReviewedPosting>(changed).is_err(), "{field}");
        }
    }
}
