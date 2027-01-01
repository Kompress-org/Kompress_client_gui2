use super::review::{RecordChange, ValueChange, cell, each, field_kind};
use super::{AppState, State, actions::connection, parse_record_id, refused_save_error};
use crate::{commands::command_error, wire::Wire};
use common::proto::kompress::common::cell_value::Kind;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;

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

#[derive(serde::Serialize)]
pub struct CopiedField {
    column: String,
    field_type: wire::RecordFieldKind,
    source_table: String,
    source_id: Wire<i64>,
    source_revision: Wire<i64>,
    latest_revision: Wire<i64>,
    source_entry_id: Wire<Option<i64>>,
    latest_entry_id: Wire<Option<i64>>,
    copied: Option<Wire<Kind>>,
    manual: Option<Wire<Kind>>,
    latest: Option<Wire<Kind>>,
    after: Option<Wire<Kind>>,
    /// The field may hold a manual value over its copy.
    overridable: bool,
}

impl TryFrom<wire::CopiedField> for CopiedField {
    type Error = String;

    fn try_from(field: wire::CopiedField) -> Result<Self, String> {
        Ok(Self {
            column: field.column,
            field_type: field_kind(field.field_type)?,
            source_table: field.source_table,
            source_id: Wire(field.source_id),
            source_revision: Wire(field.source_revision),
            latest_revision: Wire(field.latest_revision),
            source_entry_id: Wire(field.source_entry_id),
            latest_entry_id: Wire(field.latest_entry_id),
            copied: cell(field.copied),
            manual: cell(field.manual),
            latest: cell(field.latest),
            after: cell(field.after),
            overridable: field.overridable,
        })
    }
}

/// The copied fields of a record and what the chosen ones change.
#[derive(serde::Serialize)]
pub struct CopiedFields {
    fields: Vec<CopiedField>,
    preview_token: String,
    changes: Vec<ValueChange>,
    ledgers: Vec<RecordChange>,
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
) -> Result<CopiedFields, String> {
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
    Ok(CopiedFields {
        fields: each(result.fields)?,
        preview_token: result.preview_token,
        changes: each(result.changes)?,
        ledgers: each(result.ledgers)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn copied_fields_keep_exact_source_and_movement_ids() {
        let result = serde_json::to_value(CopiedField::try_from(wire::CopiedField {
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
        }).unwrap()).unwrap();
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
