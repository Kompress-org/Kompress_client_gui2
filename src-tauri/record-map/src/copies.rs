use crate::{name, rows::{MAX_VALUE, positive}};
use anyhow::{Result, ensure};
use common::iso_money::{money_from_proto, money_text};
use common::proto::kompress::common::cell_value::Kind;
use common::proto::kompress::tables_data::{
    CopiedField, CopiedFieldsRequest, tables_data_client::TablesDataClient,
};
use kompress_app::{grpc::GrpcClient, transport::authenticated_request};
use serde::Serialize;
use std::collections::HashMap;

#[derive(Serialize)]
pub struct CopySource {
    table: String,
    id: String,
    version: String,
    manual: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    expected: Option<String>,
}

fn copy_text(cell: Kind) -> Option<String> {
    let text = match cell {
        Kind::Empty(_) => String::new(),
        Kind::Integer(value) => value.to_string(),
        Kind::Link(link) => link.id.to_string(),
        Kind::Boolean(value) => value.to_string(),
        Kind::Money(value) => format!("{} {}", money_text(&money_from_proto(&value).ok()?), value.currency),
        Kind::Text(value) | Kind::Decimal(value) | Kind::Temporal(value) => value,
    };
    (text.len() <= MAX_VALUE).then_some(text)
}

pub(super) fn project_copies(fields: Vec<CopiedField>) -> Result<HashMap<String, CopySource>> {
    let mut copies = HashMap::new();
    ensure!(fields.len() <= 1024, "Too many copied fields");
    for field in fields {
        // A ledger position is not reconstructible from the row generation alone.
        if field.source_entry_id.is_some() || field.source_id <= 0 || field.source_version <= 0 {
            continue;
        }
        name(&field.column)?;
        name(&field.source_table)?;
        let copied = CopySource {
            table: field.source_table,
            id: field.source_id.to_string(),
            version: field.source_version.to_string(),
            manual: field.manual.is_some(),
            expected: field.copied.and_then(|v| v.kind).and_then(copy_text),
        };
        ensure!(copies.insert(field.column, copied).is_none(), "Duplicate copied field");
    }
    Ok(copies)
}

/// Read the positions of individual copied outputs at the editor revision.
/// The link that filled them can now point at an entirely different generation.
pub async fn copies(
    client: GrpcClient, profile: String, table: String, id: String, revision: String,
) -> Result<HashMap<String, CopySource>> {
    name(&profile)?;
    name(&table)?;
    let request = authenticated_request(client.auth_token.as_deref(), CopiedFieldsRequest {
        profile_name: profile, table_name: table, id: positive(&id)?,
        expected_revision: positive(&revision)?, selections: Vec::new(), preview_token: String::new(),
    })?;
    let response = TablesDataClient::new(client.channel).preview_copied_fields(request).await?;
    project_copies(response.into_inner().fields)
}
