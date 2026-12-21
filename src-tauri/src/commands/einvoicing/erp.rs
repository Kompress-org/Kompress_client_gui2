//! Commit a reviewed ERP draft with the normal transactional import API.
//! Links resolve inside the transaction, including links to earlier stages.
use crate::{commands::command_error, grpc::GrpcClient, state::AppState};
use common::cell_input::{ImportedLinks, convert_import_value};
use common::field_type::FieldType;
use common::iso_money::{
    can_pad_to_currency, money_from_decimal, money_to_proto, parse_decimal_exact,
};
use common::proto::kompress::common::CellKind;
use common::proto::kompress::tables_data::{
    ImportLinkMatch, RowNavigationMode, StageTableDataImportRequest, TableDataImportRow,
    import_link_match::By,
};
use serde::Deserialize;
use std::collections::HashMap;
use tauri::State;

type Row = HashMap<String, String>;

fn problem(key: &str) -> String {
    serde_json::json!({ "i18n_key": key }).to_string()
}

fn column_problem(table: &str, name: &str) -> anyhow::Error {
    anyhow::anyhow!(serde_json::json!({
        "i18n_key": "erp-invalid", "args": { "field": format!("{table}.{name}") }
    }).to_string())
}

/// Peppol line and VAT calculations return integer hundredths. Keep their
/// decimal spelling at the same native boundary as the rest of the desktop.
#[tauri::command]
pub fn einvoicing_draft_amounts(
    currency: String,
    hundredths: Vec<String>,
) -> Result<HashMap<String, common::proto::kompress::common::Money>, String> {
    hundredths
        .into_iter()
        .map(|digits| {
            let magnitude = digits.strip_prefix('-').unwrap_or(&digits);
            if magnitude.is_empty() || !magnitude.bytes().all(|b| b.is_ascii_digit()) {
                return Err(problem("erp-invalid-amount"));
            }
            let mut amount = parse_decimal_exact(&digits).map_err(|_| problem("erp-invalid-amount"))?;
            amount.set_scale(2).map_err(|_| problem("erp-invalid-amount"))?;
            let money = money_from_decimal(amount, &currency).map_err(|_| problem("erp-invalid-amount"))?;
            if !can_pad_to_currency(&money) || money.currency().exponent > 2 {
                return Err(problem("erp-money-precision"));
            }
            Ok((digits, money_to_proto(&money)))
        })
        .collect()
}

#[derive(Deserialize)]
pub struct InvoiceDraft {
    seller: Row,
    buyer: Row,
    header: Row,
    lines: Vec<Row>,
    line_adjustments: Vec<Vec<Row>>,
    references: Vec<Row>,
    payments: Vec<Row>,
    adjustments: Vec<Row>,
    vat: Vec<Row>,
}

async fn stage(
    client: &mut GrpcClient,
    profile: &str,
    session: &str,
    table: &str,
    rows: Vec<Row>,
    links: &[(&str, &str)],
) -> anyhow::Result<()> {
    if rows.is_empty() {
        return Ok(());
    }
    let descriptor = client
        .get_table_import_descriptor(profile.into(), table.into())
        .await?;
    let schema = client
        .get_table_structure(profile.into(), table.into())
        .await?;
    let mut batch = StageTableDataImportRequest {
        import_id: session.into(),
        table_name: table.into(),
        expected_table_revision: descriptor.table_revision,
        rows: Vec::new(),
    };
    for row in rows {
        let mut data = HashMap::new();
        for (name, raw) in row {
            let column = schema
                .columns
                .iter()
                .find(|c| c.name == name)
                .ok_or_else(|| column_problem(table, &name))?;
            let kind = CellKind::try_from(column.cell_kind).map_err(|_| column_problem(table, &name))?;
            let field = FieldType::parse(&column.field_type).map_err(|_| column_problem(table, &name))?;
            let value =
                convert_import_value(&raw, kind, &field, &column.currency, ImportedLinks::Labels)
                    .map_err(|_| column_problem(table, &name))?;
            data.insert(name, value.into());
        }
        let link_matches = links
            .iter()
            .map(|&(column, target)| ImportLinkMatch {
                link_column: column.into(),
                by: Some(By::TargetColumn(target.into())),
            })
            .collect();
        batch.rows.push(TableDataImportRow {
            data,
            link_matches,
            ..Default::default()
        });
        if batch.rows.len() == 100 {
            client.stage_table_data_import(batch.clone()).await?;
            batch.rows.clear();
        }
    }
    if !batch.rows.is_empty() {
        client.stage_table_data_import(batch).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn einvoicing_create_draft(
    state: State<'_, AppState>,
    profile: String,
    draft: InvoiceDraft,
) -> Result<Option<String>, String> {
    let _reservation = state.imports.reserve().ok_or_else(|| problem("erp-import-busy"))?;
    let mut client = crate::state::lock_state(&state.grpc, "connection")?
        .as_ref()
        .ok_or("not connected")?
        .clone();
    let number = draft
        .header
        .get("Number")
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| problem("erp-missing-number"))?
        .clone();
    if draft.line_adjustments.len() != draft.lines.len() {
        return Err(problem("erp-adjustment-owner"));
    }
    if draft.lines.is_empty() || draft.vat.is_empty() {
        return Err(problem("erp-lines-vat"));
    }
    let session = client
        .begin_table_data_import(profile.clone())
        .await
        .map_err(command_error)?
        .import_id;
    let result: anyhow::Result<()> = async {
        let mut header = draft.header;
        let mut parties = [draft.seller, draft.buyer];
        for (row, role) in parties.iter_mut().zip(["Seller", "Buyer"]) {
            let key = format!("{session}/{role}");
            row.insert("Snapshot key".into(), key.clone());
            header.insert(role.into(), key);
        }
        stage(
            &mut client,
            &profile,
            &session,
            "einvoice_parties",
            parties.into(),
            &[],
        )
        .await?;
        stage(
            &mut client,
            &profile,
            &session,
            "einvoices",
            vec![header],
            &[("Buyer", "Snapshot key"), ("Seller", "Snapshot key")],
        )
        .await?;
        let mut lines = draft.lines;
        let mut adjustments = Vec::new();
        for (index, (line, changes)) in lines.iter_mut().zip(draft.line_adjustments).enumerate() {
            let key = format!("{session}/line/{index}");
            line.insert("Line key".into(), key.clone());
            for mut change in changes {
                change.insert("Line".into(), key.clone());
                adjustments.push(change);
            }
        }
        for (table, mut rows) in [
            ("einvoice_lines", lines),
            ("einvoice_references", draft.references),
            ("einvoice_payments", draft.payments),
            ("einvoice_adjustments", draft.adjustments),
            ("einvoice_vat", draft.vat),
        ] {
            for row in &mut rows {
                row.insert("Invoice".into(), number.clone());
            }
            stage(
                &mut client,
                &profile,
                &session,
                table,
                rows,
                &[("Invoice", "Number")],
            )
            .await?;
        }
        stage(
            &mut client,
            &profile,
            &session,
            "einvoice_line_adjustments",
            adjustments,
            &[("Line", "Line key")],
        )
        .await?;
        let result = client.commit_table_data_import(session.clone()).await?;
        anyhow::ensure!(result.success, problem("erp-import-failed"));
        Ok(())
    }
    .await;
    if let Err(error) = result {
        let _ = client.abort_table_data_import(session).await;
        return Err(command_error(error));
    }
    // A concurrent insert may have become the latest invoice. Never open
    // someone else's draft or treat a failed navigation read as a failed save.
    let latest = client
        .get_last_table_data(profile, "einvoices".into(), RowNavigationMode::Id)
        .await
        .ok();
    Ok(latest.and_then(|last| {
        let saved = last.row?.data;
        (saved.get("Number") == Some(&number)).then(|| last.last_id.to_string())
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_invoice_hundredths_keep_their_currency() {
        let values =
            einvoicing_draft_amounts("EUR".into(), vec!["2460".into(), "1".into(), "-1".into()]).unwrap();
        assert_eq!(values["2460"].amount, "24.60");
        assert_eq!(values["1"].amount, "0.01");
        assert_eq!(values["1"].currency, "EUR");
        assert_eq!(values["-1"].amount, "-0.01");
        assert!(einvoicing_draft_amounts("EUR".into(), vec!["-".into()]).is_err());
        assert!(einvoicing_draft_amounts("EUR".into(), vec!["1.2".into()]).is_err());
    }
}
