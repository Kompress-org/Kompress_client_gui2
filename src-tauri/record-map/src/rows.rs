use crate::{metadata, name};
use anyhow::{Result, ensure};
use common::proto::kompress::search2::{ColumnFilter, FilterType, Search2Request, Search2Response};
use common::proto::kompress::tables_data::{
    GetTableDataResponse, ResolvedTableLinkStatus, ValueOverride,
};
use kompress_app::grpc::GrpcClient;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

const PAGE_SIZE: usize = 20;
const MAX_FIELDS: usize = 128;
pub(super) const MAX_VALUE: usize = 4096;
const MAX_PROJECTION: usize = 256 * 1024;

#[derive(Serialize)]
pub struct Link {
    id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    version: Option<String>,
    blocked: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    id: String,
    version: String,
    revision: String,
    data: HashMap<String, String>,
    links: HashMap<String, Link>,
    overrides: Vec<String>,
    #[serde(skip_serializing_if = "HashMap::is_empty")]
    expected: HashMap<String, String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    omitted: Vec<String>,
    lookups_suspended: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    rows: Vec<Row>,
    offset: u32,
    total: Option<String>,
    has_more: bool,
    link_column: String,
}

#[derive(Deserialize)]
#[serde(tag = "direction", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum Cursor {
    Next { id: String, link_column: String },
    Previous { id: String, link_column: String },
}

impl Cursor {
    fn boundary(&self) -> Result<i64> {
        match self {
            Self::Next { id, .. } | Self::Previous { id, .. } => positive(id),
        }
    }

    fn link(&self) -> &str {
        match self {
            Self::Next { link_column, .. } | Self::Previous { link_column, .. } => link_column,
        }
    }
}

pub(super) fn positive(value: &str) -> Result<i64> {
    let number: i64 = value.parse()?;
    ensure!(number > 0 && number.to_string() == value, "Invalid map record identity");
    Ok(number)
}

struct Projection {
    fields: HashSet<String>,
    remaining: usize,
}

impl Projection {
    fn new(fields: Vec<String>) -> Result<Self> {
        ensure!(fields.len() <= MAX_FIELDS, "Too many selected map fields");
        for field in &fields {
            name(field)?;
        }
        Ok(Self { fields: fields.into_iter().collect(), remaining: MAX_PROJECTION })
    }

    fn take(&mut self, field: &str, value: &str) -> bool {
        let bytes = field.len() + value.len();
        if bytes > self.remaining || value.len() > MAX_VALUE {
            return false;
        }
        self.remaining -= bytes;
        true
    }

    fn project(
        &mut self, id: i64, version: i64, values: HashMap<String, String>, overrides: Vec<ValueOverride>,
    ) -> Result<Row> {
        let id = id.to_string();
        ensure!(values.get("id").is_none_or(|value| *value == id), "Map row identity changed");
        let revision = values.get("row_revision").cloned().unwrap_or_else(|| "0".into());
        ensure!(revision == "0" || positive(&revision).is_ok(), "Invalid map row revision");
        let mut row = Row {
            id, revision, version: version.to_string(), links: HashMap::new(),
            overrides: Vec::new(), expected: HashMap::new(), omitted: Vec::new(),
            data: HashMap::new(), lookups_suspended: false,
        };
        for (field, value) in values {
            if !self.fields.contains(&field) {
                continue;
            }
            if self.take(&field, &value) {
                row.data.insert(field, value);
            } else {
                row.omitted.push(field);
            }
        }
        for warning in overrides {
            if self.fields.contains(&warning.column) {
                if !warning.expected_value.is_empty() && self.take(&warning.column, &warning.expected_value) {
                    row.expected.insert(warning.column.clone(), warning.expected_value);
                }
                row.overrides.push(warning.column);
            }
        }
        Ok(row)
    }
}

pub(super) fn project_record(
    id: i64, version: Option<i64>, fields: Vec<String>, response: GetTableDataResponse,
) -> Result<Row> {
    ensure!(response.row_version > 0 && version.is_none_or(|v| v == response.row_version), "Map row version changed");
    let mut row = Projection::new(fields)?.project(
        id, response.row_version, response.data, response.value_overrides,
    )?;
    row.lookups_suspended = response.lookups_suspended;
    for (field, link) in response.resolved_links {
        let Some(value) = row.data.get(&field) else { continue };
        let status = ResolvedTableLinkStatus::try_from(link.status)?;
        let can_follow = matches!(status, ResolvedTableLinkStatus::Current | ResolvedTableLinkStatus::Superseded)
            && link.id > 0 && link.id.to_string() == *value;
        let version = link.saved.filter(|s| can_follow && s.version > 0).map(|s| s.version.to_string());
        row.links.insert(field, Link {
            id: value.clone(),
            blocked: version.is_none(),
            version,
        });
    }
    Ok(row)
}

pub async fn row(
    mut client: GrpcClient, profile: String, table: String, id: String,
    fields: Vec<String>, version: Option<String>,
) -> Result<Row> {
    name(&profile)?;
    name(&table)?;
    let id = positive(&id)?;
    let version = version.as_deref().map(positive).transpose()?;
    let response = match version {
        Some(version) => client.get_table_data_version(profile, table, id, version).await?,
        None => client.get_table_data(profile, table, id).await?,
    };
    project_record(id, version, fields, response)
}

pub(super) fn page_request(
    profile: String, table: String, link: &str, parent: &str, cursor: Option<&Cursor>,
) -> Result<Search2Request> {
    let before = matches!(cursor, Some(Cursor::Previous { .. }));
    let mut filters = vec![ColumnFilter {
        column_name: link.into(), filter_type: FilterType::Equals.into(),
        value: parent.into(), value2: None,
    }];
    if let Some(cursor) = cursor {
        let comparison = if before { FilterType::LessThan } else { FilterType::GreaterThan };
        filters.push(ColumnFilter {
            column_name: "id".into(), filter_type: comparison.into(),
            value: cursor.boundary()?.to_string(), value2: None,
        });
    }
    Ok(Search2Request {
        profile_name: profile, table_name: table, column_filters: filters, text_query: None,
        limit: Some((PAGE_SIZE + 1) as i32), order_by: Some("id".into()), order_desc: Some(before),
    })
}

fn page_values(content: &str) -> Result<HashMap<String, String>> {
    // Structured search spells exact decimals and money as text. Never send
    // identifiers through a floating-point JSON conversion in the webview.
    let values: HashMap<String, serde_json::Value> = serde_json::from_str(content)?;
    Ok(values.into_iter().filter_map(|(name, value)| {
        use serde_json::Value;
        let text = match value {
            Value::String(value) => value,
            Value::Null => String::new(),
            Value::Bool(value) => value.to_string(),
            Value::Number(value) if value.is_i64() || value.is_u64() => value.to_string(),
            _ => return None,
        };
        Some((name, text))
    }).collect())
}

pub(super) fn project_page(
    parent: &str, link_column: String, fields: Vec<String>, offset: u32, cursor: Option<&Cursor>,
    page: Search2Response,
) -> Result<Page> {
    let count = usize::try_from(page.total_count)?;
    ensure!(page.hits.len() == count.min(PAGE_SIZE + 1), "Map page changed");
    ensure!(cursor.is_none() || !page.hits.is_empty(), "Map page changed");
    let reverse = matches!(cursor, Some(Cursor::Previous { .. }));
    if reverse {
        ensure!(count == offset as usize + PAGE_SIZE, "Map page changed");
    }
    let has_more = reverse || page.hits.len() > PAGE_SIZE;
    let mut selected = Projection::new(fields)?;
    let mut boundary = cursor.map(Cursor::boundary).transpose()?.unwrap_or_default();
    let mut rows = Vec::new();
    for hit in page.hits {
        let ordered = if reverse { hit.id < boundary } else { hit.id > boundary };
        ensure!(hit.id > 0 && ordered, "Map result identity changed");
        boundary = hit.id;
        let values = page_values(&hit.content_json)?;
        ensure!(values.get(&link_column).is_some_and(|id| id == parent), "Map relationship changed");
        if rows.len() < PAGE_SIZE {
            // Only a preview. Hydrate a single row on explicit expansion for
            // its actual generation, overrides and resolved link positions.
            rows.push(selected.project(hit.id, 0, values, Vec::new())?);
        }
    }
    if reverse {
        rows.reverse();
    }
    // With a cursor the count is scoped to the filtered side of the cursor.
    let total = cursor.is_none().then(|| count.to_string());
    Ok(Page { rows, offset, total, has_more, link_column })
}

pub(super) fn verified_search(
    cursor: &Cursor, link: Result<String>, page: Result<Search2Response>,
) -> Result<(String, Search2Response)> {
    let column = link?;
    ensure!(column == cursor.link(), "Map relationship changed");
    Ok((column, page?))
}

pub async fn children(
    mut client: GrpcClient, profile: String, parent_table: String, parent_id: String,
    child_table: String, fields: Vec<String>, offset: u32, link_column: Option<String>, cursor: Option<Cursor>,
) -> Result<Page> {
    positive(&parent_id)?;
    name(&profile)?;
    name(&parent_table)?;
    name(&child_table)?;
    ensure!(offset == 0 || cursor.is_some(), "Missing map page cursor");
    ensure!(offset.checked_add(PAGE_SIZE as u32).is_some(), "Invalid map page");
    let resolve = metadata::current_child_link(
        client.clone(), profile.clone(), &parent_table, &child_table, link_column.as_deref(),
    );
    let (column, page) = if let Some(position) = &cursor {
        // The last page supplies only a hint. Search2 independently authorizes
        // the child. Never expose its rows or error unless the catalog agrees.
        name(position.link())?;
        let query = page_request(profile, child_table.clone(), position.link(), &parent_id, Some(position))?;
        let (column, page) = tokio::join!(resolve, client.search_table(query));
        verified_search(position, column, page)?
    } else {
        let column = resolve.await?;
        let query = page_request(profile, child_table, &column, &parent_id, None)?;
        (column, client.search_table(query).await?)
    };
    project_page(&parent_id, column, fields, offset, cursor.as_ref(), page)
}
