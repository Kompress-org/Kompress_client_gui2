use crate::name;
use anyhow::{Result, ensure};
use common::field_type::FieldType;
use common::proto::kompress::table_definition::{GetTableCatalogResponse, LedgerPostingDirection, TableDetail};
use common::script_operations::LedgerEffectOperation;
use kompress_app::field_info::{
    ColumnInfo, ColumnLinkMode, LedgerSourceInfo, LedgerTargetInfo, LinkedValueSource,
    ScriptInputKind, build_table_column_info,
};
use kompress_app::grpc::GrpcClient;
use kompress_app::scripts::{ScriptDependencyKind, TableScript, scripts_from_response};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};

#[derive(Serialize)]
pub struct Link {
    column: String,
    target: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Table {
    profile: String,
    table: String,
    display_columns: Vec<String>,
    links: Vec<Link>,
    #[serde(skip_serializing_if = "HashMap::is_empty")]
    sources: HashMap<String, Sources>,
}

#[derive(Default, Serialize)]
struct Sources {
    #[serde(skip_serializing_if = "Option::is_none")]
    linked_value: Option<LinkedValueSource>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    ledger_sources: Vec<LedgerSourceInfo>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    ledger_targets: Vec<LedgerTargetInfo>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Column {
    #[serde(flatten)]
    info: ColumnInfo,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    aggregate_targets: BTreeMap<usize, String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    currency_column: Option<String>,
}

pub(super) fn project_catalog(response: GetTableCatalogResponse) -> Vec<Table> {
    let visible: HashSet<_> = response.tables.iter().map(|t| t.name.clone()).collect();
    response.tables.into_iter().map(|t| Table {
        profile: t.profile_name,
        table: t.name,
        display_columns: t.row_display_columns,
        sources: HashMap::new(),
        links: t.depends_on.into_iter()
            .filter(|link| visible.contains(&link.table_name))
            .map(|link| Link { column: link.column_name, target: link.table_name })
            .collect(),
    }).collect()
}

// The profile service alone knows which fields are projections and which
// post to another table. Reduce it once, alongside the map's catalog, without
// forwarding whole table definitions, scripts, settings or row data.
pub(super) fn attach_sources(tables: &mut [Table], details: Vec<TableDetail>) -> Result<()> {
    let mut index = HashMap::new();
    for (i, table) in tables.iter().enumerate() {
        ensure!(index.insert(table.table.clone(), i).is_none(), "Ambiguous map table");
    }
    let mut budget = 8192usize;
    for detail in details {
        let Some(&i) = index.get(&detail.name) else { continue };
        ensure!(tables[i].profile == detail.profile_name, "Table owner changed");
        let links: HashMap<_, _> = tables[i].links.iter()
            .map(|link| (link.column.clone(), link.target.clone())).collect();
        for column in detail.columns {
            let edges = column.ledger_postings.len() + usize::from(column.linked_value.is_some());
            ensure!(edges <= budget, "Too many map sources");
            budget -= edges;
            if let Some(value) = column.linked_value {
                let source = LinkedValueSource {
                    source_table: links.get(&value.link_column).cloned(),
                    link_column: value.link_column,
                    source_column: value.source_column,
                    mode: Some(ColumnLinkMode::from_proto(value.mode)?),
                    overridable: value.overridable,
                    source_script: None,
                };
                tables[i].sources.entry(column.name.clone()).or_default().linked_value = Some(source);
            }
            for posting in column.ledger_postings {
                let Some(target) = links.get(&posting.link_column) else { continue };
                let Some(&j) = index.get(target) else { continue };
                let operation = match FieldType::parse(&column.field_type)? {
                    FieldType::Boolean => LedgerEffectOperation::Boolean,
                    FieldType::Text => LedgerEffectOperation::Enum,
                    _ => match LedgerPostingDirection::try_from(posting.direction)? {
                        LedgerPostingDirection::Add => LedgerEffectOperation::Add,
                        LedgerPostingDirection::Subtract => LedgerEffectOperation::Subtract,
                    },
                };
                let date_column = (!posting.date_column.is_empty()).then_some(posting.date_column);
                let outgoing = LedgerTargetInfo {
                    operation, target_table: target.clone(), target_column: posting.target_column.clone(),
                    link_column: posting.link_column.clone(), date_column: date_column.clone(),
                };
                let incoming = LedgerSourceInfo {
                    operation, table: detail.name.clone(), column: column.name.clone(),
                    link_column: posting.link_column, date_column, source_script: None,
                };
                tables[i].sources.entry(column.name.clone()).or_default().ledger_targets.push(outgoing);
                tables[j].sources.entry(posting.target_column).or_default().ledger_sources.push(incoming);
            }
        }
    }
    Ok(())
}

pub async fn catalog(mut client: GrpcClient, profile: String) -> Result<Vec<Table>> {
    name(&profile)?;
    let mut catalog_client = client.clone();
    let scope = (profile != "global").then(|| profile.clone());
    let (tables, details) = tokio::join!(
        catalog_client.get_table_catalog(scope),
        client.get_profile_details(profile),
    );
    let mut tables = project_catalog(tables?);
    if !tables.is_empty() {
        attach_sources(&mut tables, details?.tables)?;
    }
    Ok(tables)
}

// A table structure does not identify the storage owner. Revalidate visibility,
// ownership and both link directions with one current, role-filtered catalog.
pub(super) async fn current_child_link(
    mut client: GrpcClient, profile: String, parent: &str, child: &str, explicit: Option<&str>,
) -> Result<String> {
    let scope = (profile != "global").then_some(profile);
    let mut response = client.get_table_catalog(scope).await?;
    response.tables.retain(|t| t.name == parent || t.name == child);
    child_link(&project_catalog(response), parent, child, explicit)
}

/// A direct reverse hop must be unique. Two links, even in opposite directions,
/// make the server's shortest path ambiguous. A declared child reference instead
/// names its own column explicitly and need not be the only link.
pub(super) fn child_link(
    tables: &[Table], parent: &str, child: &str, explicit: Option<&str>,
) -> Result<String> {
    let find = |name: &str| {
        let mut matches = tables.iter().filter(|t| t.table == name);
        let table = matches.next().ok_or_else(|| anyhow::anyhow!("Table unavailable"))?;
        ensure!(matches.next().is_none(), "Ambiguous table identity");
        Ok::<_, anyhow::Error>(table)
    };
    let source = find(parent)?;
    let target = find(child)?;
    if explicit.is_none() {
        ensure!(
            parent != child && source.profile == target.profile
                && !source.links.iter().any(|link| link.target == child),
            "No unambiguous direct aggregate relationship"
        );
    }
    let mut matching = target.links.iter()
        .filter(|l| l.target == parent && explicit.is_none_or(|key| key == l.column));
    let link = matching.next().ok_or_else(|| anyhow::anyhow!("Related link unavailable"))?;
    ensure!(matching.next().is_none(), "Ambiguous related link");
    name(&link.column)?;
    Ok(link.column.clone())
}

pub(super) fn aggregate_targets(script: &TableScript) -> BTreeMap<usize, String> {
    script.dependencies.iter().enumerate().filter_map(|(index, dep)| {
        matches!(&dep.kind, ScriptDependencyKind::RelatedAggregate { .. })
            .then(|| (index, dep.target_table.clone()))
    }).collect()
}

pub async fn columns(
    mut client: GrpcClient, profile: String, table: String, metadata_profile: Option<String>,
) -> Result<Vec<Column>> {
    let scope = metadata_profile.unwrap_or_else(|| profile.clone());
    for key in [&profile, &scope, &table] {
        name(key)?;
    }
    let mut scripts_client = client.clone();
    let (structure, scripts) = tokio::join!(
        client.get_table_structure(scope.clone(), table.clone()),
        scripts_client.get_table_scripts(profile.clone(), table.clone()),
    );
    let structure = structure?;
    let scripts = match scripts {
        Ok(response) => scripts_from_response(response)?,
        Err(error) if error.chain().any(|cause| {
            cause.downcast_ref::<tonic::Status>()
                .is_some_and(|s| s.code() == tonic::Code::PermissionDenied)
        }) => Vec::new(),
        Err(error) => return Err(error),
    };
    ensure!(structure.columns.len() <= 1024, "Too many map columns");
    ensure!(
        scripts.iter().map(|s| s.dependencies.len()).sum::<usize>() <= 2048
            && scripts.iter().all(|s| s.script.len() + s.display_equation.len() + s.description.len() <= 16384),
        "Map formulas exceed the size limit"
    );
    let infos = build_table_column_info(&table, &structure, &[], &scripts, &[])?;
    let by_script: HashMap<_, _> = scripts.iter().map(|s| (s.id, s)).collect();
    let currencies: HashMap<_, _> = structure.columns.into_iter()
        .filter(|c| !c.currency_column.is_empty())
        .map(|c| (c.name, c.currency_column))
        .collect();
    Ok(infos.into_iter().map(|mut info| {
        let mut targets = BTreeMap::new();
        if let Some(script) = &mut info.script {
            if let Some(source) = by_script.get(&script.id) {
                targets = aggregate_targets(source);
            }
            // Same-table source formulas already occur on their own columns.
            for input in &mut script.inputs {
                if let ScriptInputKind::ThisRow { source_script, .. } = input {
                    *source_script = None;
                }
            }
        }
        Column {
            currency_column: currencies.get(&info.name).cloned(),
            aggregate_targets: targets,
            info,
        }
    }).collect())
}
