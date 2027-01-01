use super::review::{LedgerPosting, RowChange, cell, each};
use super::{AppState, State, actions::connection, parse_record_id};
use crate::{commands::command_error, wire::Wire};
use common::proto::kompress::common::cell_value::Kind;
use common::proto::kompress::tables_data::{self as wire, tables_data_client::TablesDataClient};
use kompress_app::transport::authenticated_request;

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

/// A posting that can be moved to another record, with what it puts into the ledger.
#[derive(serde::Serialize)]
pub struct LedgerSource {
    source: Option<Selection>,
    movements: Vec<LedgerPosting>,
}

#[derive(serde::Serialize)]
pub struct LedgerSources {
    rows: Vec<LedgerSource>,
    more: bool,
}

/// A balance before and after. A blocked one keeps the correction from being saved.
#[derive(serde::Serialize)]
pub struct BalanceChange {
    id: Wire<i64>,
    column: String,
    before: Option<Wire<Kind>>,
    after: Option<Wire<Kind>>,
    blocked: bool,
}

#[derive(serde::Serialize)]
pub struct LedgerCorrection {
    preview_token: String,
    rows: Vec<RowChange>,
    balances: Vec<BalanceChange>,
}

#[tauri::command]
pub async fn ledger_sources(
    state: State<'_, AppState>, profile: String, table: String, id: String, offset: u32,
) -> Result<LedgerSources, String> {
    let client = connection(&state)?;
    let args = wire::LedgerSourcesRequest {
        profile_name: profile, table_name: table, id: parse_record_id(&id)?, offset,
    };
    let request = authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    let result = TablesDataClient::new(client.channel.clone()).list_ledger_sources(request)
        .await.map_err(command_error)?.into_inner();
    Ok(LedgerSources {
        rows: result.rows.into_iter().map(|row| Ok(LedgerSource {
            source: row.source.map(Selection::from),
            movements: each(row.movements)?,
        })).collect::<Result<Vec<_>, String>>()?,
        more: result.more,
    })
}

#[tauri::command]
pub async fn ledger_correction(
    state: State<'_, AppState>, profile: String, table: String, id: String, destination: String,
    selections: Vec<Selection>, confirmation: Option<String>,
) -> Result<LedgerCorrection, String> {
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
    Ok(LedgerCorrection {
        preview_token: result.preview_token,
        rows: each(result.rows)?,
        balances: result.balances.into_iter().map(|entry| BalanceChange {
            id: Wire(entry.id),
            column: entry.column,
            before: cell(entry.before),
            after: cell(entry.after),
            blocked: entry.blocked,
        }).collect(),
    })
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
        use common::proto::kompress::common::{CellValue, cell_value::Kind};
        let balance = CellValue { kind: Some(Kind::Integer(i64::MAX)) };
        assert_eq!(serde_json::to_value(cell(Some(balance))).unwrap()["Integer"], i64::MAX.to_string());
    }
}
