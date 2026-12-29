use super::{AppState, State, api, command_error, json_with_string_ids, positive_id, service};
use serde_json::Value;

#[derive(serde::Deserialize)]
pub struct MappingTarget {
    profile_name: String,
    channel: String,
    year: String,
    document: String,
}

#[derive(serde::Deserialize)]
pub struct Change {
    table: String,
    link_column: String,
    revision: String,
    column: String,
    value: String,
}

impl MappingTarget {
    fn proto(self) -> Result<api::InvoiceMappingRequest, String> {
        Ok(api::InvoiceMappingRequest {
            profile_name: self.profile_name,
            channel: self.channel,
            year: self.year,
            document: if self.document == "0" {
                0
            } else {
                positive_id(&self.document)?
            },
        })
    }
}

impl Change {
    fn proto(self) -> Result<api::MappingChange, String> {
        Ok(api::MappingChange {
            table: self.table,
            link_column: self.link_column,
            revision: self.revision.parse().map_err(command_error)?,
            column: self.column,
            value: self.value,
        })
    }
}

// Revisions and integer examples can also exceed the precision of JavaScript numbers.
fn mapping_json<T: serde::Serialize>(response: T) -> Result<Value, String> {
    fn visit(value: &mut Value) {
        match value {
            Value::Object(object) => {
                for (key, item) in object {
                    match item.as_i64() {
                        Some(n) if key == "revision" || key == "Integer" => {
                            *item = Value::String(n.to_string())
                        }
                        _ => visit(item),
                    }
                }
            }
            Value::Array(items) => items.iter_mut().for_each(visit),
            _ => {}
        }
    }
    let mut value = json_with_string_ids(response)?;
    visit(&mut value);
    Ok(value)
}

#[tauri::command]
pub async fn einvoicing_get_invoice_mapping(
    state: State<'_, AppState>,
    target: MappingTarget,
) -> Result<Value, String> {
    let (mut client, token) = service(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), target.proto()?)
        .map_err(command_error)?;
    mapping_json(
        client
            .get_invoice_mapping(request)
            .await
            .map_err(command_error)?
            .into_inner(),
    )
}

#[tauri::command]
pub async fn einvoicing_save_invoice_mapping(
    state: State<'_, AppState>,
    target: MappingTarget,
    changes: Vec<Change>,
) -> Result<Value, String> {
    let (mut client, token) = service(&state)?;
    let payload = api::SaveInvoiceMappingRequest {
        mapping: Some(target.proto()?),
        changes: changes
            .into_iter()
            .map(Change::proto)
            .collect::<Result<_, _>>()?,
    };
    let request = kompress_app::transport::authenticated_request(token.as_deref(), payload)
        .map_err(command_error)?;
    let response = client
        .save_invoice_mapping(request)
        .await
        .map_err(command_error)?
        .into_inner();
    if response.mapping.is_none() {
        return Err("Missing invoice mapping".to_string());
    }
    mapping_json(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn document_and_revision_cross_the_webview_as_text() {
        for id in [0, i64::MAX] {
            let target: MappingTarget = serde_json::from_value(serde_json::json!({
                "profile_name": "global", "channel": "One", "year": "2026", "document": id.to_string(),
            }))
            .unwrap();
            assert_eq!(target.proto().unwrap().document, id);
            let mapping = api::InvoiceMapping {
                tables: vec![api::MappedTable {
                    revision: id,
                    ..Default::default()
                }],
                ..Default::default()
            };
            let read = mapping_json(&mapping).unwrap();
            let saved = mapping_json(api::SaveInvoiceMappingResponse {
                mapping: Some(mapping),
                ..Default::default()
            })
            .unwrap();
            assert_eq!(saved["mapping"], read);
            let change: Change = serde_json::from_value(serde_json::json!({
                "table": "Bills", "link_column": "Bill", "revision": read["tables"][0]["revision"],
                "column": "Date", "value": "issued",
            }))
            .unwrap();
            assert_eq!(change.proto().unwrap().revision, id);
        }
    }
}
