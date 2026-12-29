use super::{AppState, ReceivedTarget, State, api, command_error, positive_id, service};
use crate::commands::accounting::json_with_string_ids;

/// One received document and the year whose tables are offered for it.
#[derive(serde::Deserialize)]
pub struct ChecklistTarget {
    #[serde(flatten)]
    document: ReceivedTarget,
    year: String,
}

impl ChecklistTarget {
    fn proto(self) -> Result<api::ChecklistRequest, String> {
        Ok(api::ChecklistRequest {
            document: Some(self.document.proto()?),
            year: self.year,
        })
    }
}

/// Rows and records cross the webview as text, like every other ID.
fn checklist_json<T: serde::Serialize>(response: T) -> Result<serde_json::Value, String> {
    fn visit(value: &mut serde_json::Value) {
        match value {
            serde_json::Value::Object(object) => {
                for (key, item) in object {
                    match item.as_i64() {
                        Some(id) if key == "row" || key == "record" => {
                            *item = serde_json::Value::String(id.to_string())
                        }
                        _ => visit(item),
                    }
                }
            }
            serde_json::Value::Array(items) => items.iter_mut().for_each(visit),
            _ => {}
        }
    }
    let mut value = json_with_string_ids(response)?;
    visit(&mut value);
    Ok(value)
}

#[tauri::command]
pub async fn einvoicing_get_checklist(
    state: State<'_, AppState>,
    target: ChecklistTarget,
) -> Result<serde_json::Value, String> {
    let (mut client, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), target.proto()?)
        .map_err(command_error)?;
    checklist_json(
        client
            .get_invoice_checklist(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

fn item_kind(kind: i32) -> Result<i32, String> {
    match api::ChecklistItemKind::try_from(kind).map_err(command_error)? {
        api::ChecklistItemKind::Unspecified => Err("Missing kind of a checklist item".to_string()),
        kind => Ok(kind.into()),
    }
}

#[tauri::command]
pub async fn einvoicing_set_item_needed(
    state: State<'_, AppState>,
    target: ChecklistTarget,
    kind: i32,
    row: String,
    needed: bool,
) -> Result<serde_json::Value, String> {
    let (mut client, token) = service(&state)?;
    let payload = api::SetChecklistItemNeededRequest {
        checklist: Some(target.proto()?),
        kind: item_kind(kind)?,
        row: positive_id(&row)?,
        needed,
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    checklist_json(
        client
            .set_checklist_item_needed(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn einvoicing_create_missing(
    state: State<'_, AppState>,
    target: ChecklistTarget,
) -> Result<serde_json::Value, String> {
    let (mut client, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), target.proto()?)
        .map_err(command_error)?;
    checklist_json(
        client
            .create_missing_records(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

/// Only approving and rejecting are decisions of a person.
fn decision(value: i32) -> Result<i32, String> {
    use api::ProviderApproval::{Approved, Rejected};
    match api::ProviderApproval::try_from(value).map_err(command_error)? {
        decision @ (Approved | Rejected) => Ok(decision.into()),
        other => Err(format!("Not a decision: {}", other.as_str_name())),
    }
}

#[tauri::command]
pub async fn einvoicing_decide(
    state: State<'_, AppState>,
    target: ChecklistTarget,
    approval: i32,
    note: String,
    with_open_items: bool,
    tell_supplier: Option<api::InvoiceAnswer>,
    verified_ibans: Vec<String>,
) -> Result<serde_json::Value, String> {
    let (mut client, token) = service(&state)?;
    let payload = api::DecideReceivedInvoiceRequest {
        checklist: Some(target.proto()?),
        decision: decision(approval)?,
        note,
        with_open_items,
        tell_supplier,
        verified_ibans,
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    checklist_json(
        client
            .decide_received_invoice(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_and_records_cross_the_webview_as_text() {
        let value = checklist_json(api::InvoiceChecklist {
            document: Some(api::ReceivedDocument {
                id: i64::MAX,
                ..Default::default()
            }),
            items: vec![api::ChecklistItem {
                row: i64::MAX,
                links: vec![api::ChecklistLink {
                    record: i64::MAX,
                    ..Default::default()
                }],
                ..Default::default()
            }],
            ..Default::default()
        })
        .unwrap();
        for path in ["/document/id", "/items/0/row", "/items/0/links/0/record"] {
            assert_eq!(
                value.pointer(path).unwrap(),
                &i64::MAX.to_string(),
                "{path}"
            );
        }
    }

    #[test]
    fn a_target_names_the_document_and_the_year() {
        let target = |id: &str| {
            serde_json::from_value::<ChecklistTarget>(serde_json::json!({
                "profile_name": "global", "channel": "One", "id": id, "year": "rok_2026",
            }))
            .unwrap()
            .proto()
        };
        let request = target("7").unwrap();
        assert_eq!(
            (request.document.unwrap().id, request.year.as_str()),
            (7, "rok_2026")
        );
        assert!(target("0").is_err() && target("seven").is_err());
    }

    #[test]
    fn only_known_kinds_and_real_decisions_go_out() {
        assert!(item_kind(0).is_err() && item_kind(99).is_err());
        assert_eq!(item_kind(3).unwrap(), 3);
        assert!([0, 1, 99].into_iter().all(|value| decision(value).is_err()));
        assert_eq!((decision(2).unwrap(), decision(3).unwrap()), (2, 3));
    }
}
