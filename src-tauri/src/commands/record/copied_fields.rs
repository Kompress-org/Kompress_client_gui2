use super::{
    AppState, State, actions::connection, duplicate::value_changes,
    ledger_correction::record_changes_json, parse_record_id, refused_save_error,
};
use crate::commands::command_error;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

#[derive(serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum Action {
    Refresh,
    ResetOverride,
    RefreshReplaceOverride,
    KeepAsManual,
}

#[derive(serde::Deserialize)]
pub struct Selection {
    column: String,
    action: Action,
}

impl From<Selection> for wire::CopiedFieldSelection {
    fn from(selection: Selection) -> Self {
        let action = match selection.action {
            Action::Refresh => wire::CopiedFieldAction::Refresh,
            Action::ResetOverride => wire::CopiedFieldAction::ResetOverride,
            Action::RefreshReplaceOverride => wire::CopiedFieldAction::RefreshReplaceOverride,
            Action::KeepAsManual => wire::CopiedFieldAction::KeepAsManual,
        };
        Self { column: selection.column, action: action.into() }
    }
}

fn field_json(field: wire::CopiedField) -> Result<Value, String> {
    Ok(json!({
        "column": field.column,
        "field_type": super::field_kind(field.field_type)?,
        "source_table": field.source_table,
        "source_id": field.source_id.to_string(),
        "source_revision": field.source_revision.to_string(),
        "latest_revision": field.latest_revision.to_string(),
        "source_entry_id": field.source_entry_id.map(|id| id.to_string()),
        "latest_entry_id": field.latest_entry_id.map(|id| id.to_string()),
        "copied": super::cell_json(field.copied.as_ref()),
        "manual": super::cell_json(field.manual.as_ref()),
        "latest": super::cell_json(field.latest.as_ref()),
        "after": super::cell_json(field.after.as_ref()),
        "overridable": field.overridable,
    }))
}

#[tauri::command]
pub async fn copied_fields(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    id: String,
    revision: String,
    selections: Vec<Selection>,
    confirmation: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let apply = confirmation.is_some();
    let args = wire::CopiedFieldsRequest {
        profile_name: profile.clone(),
        table_name: table.clone(),
        id: parse_record_id(&id)?,
        expected_revision: parse_record_id(&revision)?,
        selections: selections.into_iter().map(Into::into).collect(),
        preview_token: confirmation.unwrap_or_default(),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let mut tables = TablesDataClient::new(client.channel.clone());
    let result = if apply {
        tables.apply_copied_fields(request).await
    } else {
        tables.preview_copied_fields(request).await
    }.map_err(|status| refused_save_error(&state, &profile, &table, status))?.into_inner();
    Ok(json!({
        "fields": result.fields.into_iter().map(field_json).collect::<Result<Vec<_>, _>>()?,
        "preview_token": result.preview_token,
        "changes": value_changes(result.changes)?,
        "ledgers": record_changes_json(result.ledgers)?,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copied_fields_keep_exact_source_and_movement_ids() {
        let result = field_json(wire::CopiedField {
            field_type: wire::RecordFieldKind::Text.into(),
            source_id: i64::MAX,
            source_revision: i64::MAX - 1,
            latest_revision: i64::MAX,
            source_entry_id: Some(i64::MAX - 2),
            latest_entry_id: Some(i64::MAX - 1),
            manual: Some(common::proto::kompress::common::CellValue {
                kind: Some(common::proto::kompress::common::cell_value::Kind::Text(String::new())),
            }),
            ..Default::default()
        }).unwrap();
        assert_eq!(result["source_id"], i64::MAX.to_string());
        assert_eq!(result["source_revision"], (i64::MAX - 1).to_string());
        assert_eq!(result["latest_revision"], i64::MAX.to_string());
        assert_eq!(result["source_entry_id"], (i64::MAX - 2).to_string());
        assert_eq!(result["latest_entry_id"], (i64::MAX - 1).to_string());
        assert_eq!(result["manual"]["Text"], "");
        assert!(result["copied"].is_null());
        assert_eq!(result["overridable"], false);
    }

    #[test]
    fn every_choice_of_the_dialog_reaches_the_server_as_its_own_action() {
        for (name, action) in [
            ("refresh", wire::CopiedFieldAction::Refresh),
            ("reset_override", wire::CopiedFieldAction::ResetOverride),
            ("refresh_replace_override", wire::CopiedFieldAction::RefreshReplaceOverride),
            ("keep_as_manual", wire::CopiedFieldAction::KeepAsManual),
        ] {
            let selection: Selection = serde_json::from_value(json!({ "column": "Cena", "action": name })).unwrap();
            let sent = wire::CopiedFieldSelection::from(selection);
            assert_eq!(sent.column, "Cena");
            assert_eq!(sent.action(), action);
        }
    }
}
