use super::duplicate::{changes_json, movement_json};
use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::common::{CellValue, cell_value::Kind};
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

pub(super) fn ledger_json(ledgers: Vec<wire::LedgerTargetChange>) -> Value {
    Value::Array(ledgers.into_iter().map(|row| json!({
        "table_name": row.table_name,
        "id": row.id.to_string(),
        "changes": row.changes.into_iter().map(super::duplicate::value_change_json).collect::<Vec<_>>(),
        "blocked_columns": row.blocked_columns,
    })).collect())
}

#[derive(serde::Deserialize, serde::Serialize)]
pub struct Selection {
    table_name: String,
    id: String,
    link_column: String,
    expected_revision: String,
}

impl From<wire::LedgerMove> for Selection {
    fn from(row: wire::LedgerMove) -> Self {
        Self {
            table_name: row.table_name,
            id: row.id.to_string(),
            link_column: row.link_column,
            expected_revision: row.expected_revision.to_string(),
        }
    }
}

impl TryFrom<Selection> for wire::LedgerMove {
    type Error = String;

    fn try_from(row: Selection) -> Result<Self, String> {
        Ok(Self {
            table_name: row.table_name,
            id: parse_record_id(&row.id)?,
            link_column: row.link_column,
            expected_revision: parse_record_id(&row.expected_revision)?,
        })
    }
}

#[tauri::command]
pub async fn ledger_sources(
    state: State<'_, AppState>, profile: String, table: String, id: String, offset: u32,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let args = wire::LedgerSourcesRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?, offset,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let result = TablesDataClient::new(client.channel.clone()).list_ledger_sources(request)
        .await.map_err(command_error)?.into_inner();
    Ok(json!({
        "rows": result.rows.into_iter().map(|row| json!({
            "source": row.source.map(Selection::from),
            "movements": row.movements.into_iter().map(movement_json).collect::<Vec<_>>(),
        })).collect::<Vec<_>>(),
        "more": result.more,
    }))
}

fn balance(cell: Option<CellValue>) -> Option<String> {
    match cell?.kind? {
        Kind::Integer(value) => Some(value.to_string()),
        Kind::Decimal(value) => Some(value),
        Kind::Money(value) => Some(format!("{} {}", value.amount, value.currency)),
        _ => None,
    }
}

#[tauri::command]
pub async fn ledger_correction(
    state: State<'_, AppState>, profile: String, table: String, id: String, destination: String,
    selections: Vec<Selection>, confirmation: Option<String>,
) -> Result<Value, String> {
    let client = connection(&state)?;
    let apply = confirmation.is_some();
    let args = wire::LedgerCorrectionRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?,
        destination_id: parse_record_id(&destination)?,
        selections: selections.into_iter().map(wire::LedgerMove::try_from).collect::<Result<_, _>>()?,
        preview_token: confirmation.unwrap_or_default(),
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let mut tables = TablesDataClient::new(client.channel.clone());
    let result = if apply {
        tables.apply_ledger_correction(request).await
    } else {
        tables.preview_ledger_correction(request).await
    }.map_err(command_error)?.into_inner();
    Ok(json!({
        "preview_token": result.preview_token,
        "rows": changes_json(result.rows),
        "balances": result.balances.into_iter().map(|entry| json!({
            "id": entry.id.to_string(),
            "column": entry.column,
            "before": balance(entry.before),
            "after": balance(entry.after),
            "blocked": entry.blocked,
        })).collect::<Vec<_>>(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn large_balances_and_selections_remain_exact() {
        let selection = wire::LedgerMove {
            id: i64::MAX, expected_revision: i64::MAX - 1, ..Default::default()
        };
        let json = serde_json::to_value(Selection::from(selection.clone())).unwrap();
        assert_eq!(json["id"], i64::MAX.to_string());
        let parsed: Selection = serde_json::from_value(json).unwrap();
        assert_eq!(wire::LedgerMove::try_from(parsed).unwrap(), selection);
        assert_eq!(balance(Some(CellValue { kind: Some(Kind::Integer(i64::MAX)) })), Some(i64::MAX.to_string()));
    }
}
