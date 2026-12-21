use crate::state::AppState;
use tauri::State;
use common::proto::kompress::search::{ColumnConstraint, LinkedConstraint, ChildConstraint};

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SearchFieldInput {
    Column { column: String, value: String, exact: bool },
    Linked { column: String, value: String },
    Child { table: String, column: String, value: String },
}

pub(crate) fn field_constraints(fields: &[SearchFieldInput]) -> (Vec<ColumnConstraint>, Vec<LinkedConstraint>, Vec<ChildConstraint>) {
    let (mut must, mut linked, mut children) = (Vec::new(), Vec::new(), Vec::new());
    for field in fields {
        match field {
            SearchFieldInput::Column { column, value, exact } => {
                if let Some(constraint) = kompress_app::picker_query::search_field_constraint(column, value, *exact) {
                    must.push(constraint);
                }
            }
            SearchFieldInput::Linked { column, value } if !value.trim().is_empty() => linked.push(LinkedConstraint {
                link_column: column.clone(), query: value.trim().to_owned(),
            }),
            SearchFieldInput::Child { table, column, value } if !value.trim().is_empty() => children.push(ChildConstraint {
                child_table: table.clone(), link_column: column.clone(), query: value.trim().to_owned(),
            }),
            _ => {}
        }
    }
    (must, linked, children)
}

pub(crate) fn search_response_json(
    response: common::proto::kompress::search::SearchResponse,
) -> Result<serde_json::Value, String> {
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    if let Some(hits) = value
        .get_mut("hits")
        .and_then(serde_json::Value::as_array_mut)
    {
        for hit in hits {
            if let Some(fields) = hit.get_mut("field_states") {
                super::record::stringify_field_sources(fields);
            }
            for key in ["id", "version_number"] {
                if let Some(number) = hit.get(key).and_then(serde_json::Value::as_i64) {
                    hit[key] = number.to_string().into();
                }
            }
        }
    }
    Ok(value)
}

#[tauri::command]
pub async fn search(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: Option<String>,
    free_query: String,
    fields: Vec<SearchFieldInput>,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let (must, linked, children) = field_constraints(&fields);
    let resp = client
        .search(
            profile_name,
            table_name,
            free_query,
            must,
            linked,
            children,
            limit,
            offset,
            None,
        )
        .await
        .map_err(crate::commands::command_error)?;
    search_response_json(resp)
}

#[tauri::command]
pub async fn search_table(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    text_query: String,
    limit: Option<i32>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let ledger_accounts = table_name == "ledger_accounts";
    let text_query = if ledger_accounts && !text_query.is_empty() {
        super::accounting::normalize_account_number(text_query)?
    } else { text_query };
    let response = client
        .search_table(common::proto::kompress::search2::Search2Request {
            profile_name,
            table_name,
            column_filters: vec![],
            text_query: Some(text_query),
            limit,
            order_by: Some("id".to_owned()),
            order_desc: Some(false),
        })
        .await
        .map_err(crate::commands::command_error)?;
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    if let Some(hits) = value
        .get_mut("hits")
        .and_then(serde_json::Value::as_array_mut)
    {
        for hit in hits {
            if let Some(fields) = hit.get_mut("field_states") {
                super::record::stringify_field_sources(fields);
            }
            if ledger_accounts {
                let content: serde_json::Value = serde_json::from_str(hit["content_json"].as_str().unwrap_or("{}"))
                    .map_err(crate::commands::command_error)?;
                if let Some(number) = content["number"].as_str() {
                    hit["account_number"] = number.into();
                    hit["account_display"] = super::accounting::format_account_number(number).into();
                }
            }
            let id = hit.get("id").and_then(serde_json::Value::as_i64);
            if let (Some(id), Some(object)) = (id, hit.as_object_mut()) {
                object.insert("id".to_owned(), serde_json::Value::String(id.to_string()));
            }
        }
    }
    Ok(value)
}

#[tauri::command]
pub async fn search_table_by_column(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    column_name: String,
    value: String,
    limit: Option<i32>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let response = client
        .search_table(common::proto::kompress::search2::Search2Request {
            profile_name,
            table_name,
            column_filters: vec![common::proto::kompress::search2::ColumnFilter {
                column_name,
                filter_type: common::proto::kompress::search2::FilterType::Equals as i32,
                value,
                value2: None,
            }],
            text_query: None,
            limit,
            order_by: Some("id".to_owned()),
            order_desc: Some(false),
        })
        .await
        .map_err(crate::commands::command_error)?;
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    if let Some(hits) = value
        .get_mut("hits")
        .and_then(serde_json::Value::as_array_mut)
    {
        for hit in hits {
            if let Some(fields) = hit.get_mut("field_states") {
                super::record::stringify_field_sources(fields);
            }
            let id = hit.get("id").and_then(serde_json::Value::as_i64);
            if let (Some(id), Some(object)) = (id, hit.as_object_mut()) {
                object.insert("id".to_owned(), serde_json::Value::String(id.to_string()));
            }
        }
    }
    Ok(value)
}

#[tauri::command]
pub async fn search_versions(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: Option<String>,
    free_query: String,
    limit: Option<u32>,
    offset: Option<u32>,
    version_scope: i32,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let scope = match version_scope {
        1 => common::proto::kompress::search::SearchVersionScope::SavedVersions,
        2 => common::proto::kompress::search::SearchVersionScope::All,
        _ => common::proto::kompress::search::SearchVersionScope::Current,
    };
    let resp = client
        .search_versions(profile_name, table_name, free_query, limit, offset, scope)
        .await
        .map_err(crate::commands::command_error)?;
    search_response_json(resp)
}

#[tauri::command]
pub async fn search_journals(
    state: State<'_, AppState>,
    profile_name: String,
    name_query: String,
    page_size: i32,
    page_token: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .search_journals(profile_name, name_query, page_size, page_token)
        .await
        .map_err(crate::commands::command_error)?;
    let mut value = serde_json::to_value(resp).map_err(crate::commands::command_error)?;
    if let Some(journals) = value
        .get_mut("journals")
        .and_then(serde_json::Value::as_array_mut)
    {
        for journal in journals {
            if let Some(object) = journal.as_object_mut() {
                if let Some(id) = object.get("journal_id").and_then(serde_json::Value::as_i64) {
                    object.insert("journal_id".into(), id.to_string().into());
                }
            }
        }
    }
    Ok(value)
}

#[tauri::command]
pub async fn search_journals_page(
    state: State<'_, AppState>,
    profile_name: String,
    name_query: String,
    status: String,
    period_from: String,
    period_to: String,
    account: String,
    newest_first: bool,
    page_size: i32,
    page_token: String,
) -> Result<serde_json::Value, String> {
    use common::proto::kompress::accounting::{JournalStatusFilter, SearchJournalsRequest};
    let status = match status.as_str() {
        "all" => JournalStatusFilter::Unspecified,
        "open" => JournalStatusFilter::Open,
        "closed" => JournalStatusFilter::Closed,
        "unbalanced" => JournalStatusFilter::Unbalanced,
        _ => return Err("Invalid journal status filter".into()),
    };
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .search_journals_filtered(SearchJournalsRequest {
            profile_name,
            name_query,
            page_size,
            page_token,
            status: status.into(),
            period_from,
            period_to,
            account: if account.is_empty() { account } else { super::accounting::normalize_account_number(account)? },
            newest_first,
        })
        .await
        .map_err(crate::commands::command_error)?;
    let mut value = serde_json::to_value(resp).map_err(crate::commands::command_error)?;
    if let Some(journals) = value
        .get_mut("journals")
        .and_then(serde_json::Value::as_array_mut)
    {
        for journal in journals {
            if let Some(object) = journal.as_object_mut() {
                if let Some(id) = object.get("journal_id").and_then(serde_json::Value::as_i64) {
                    object.insert("journal_id".into(), id.to_string().into());
                }
            }
        }
    }
    Ok(value)
}

#[tauri::command]
pub async fn search_companies(
    state: State<'_, AppState>,
    profile_name: String,
    directory: Option<i32>,
    query: String,
) -> Result<serde_json::Value, String> {
    use common::company_registry::merge_suggestions;
    use common::proto::kompress::companies::{ListCompanySourcesRequest, SearchCompaniesResponse};
    use std::time::Duration;
    let mut client = {
        let guard = crate::state::lock_state(&state.grpc, "connection")?;
        guard.as_ref().ok_or("not connected")?.clone()
    };
    let directories = match directory {
        Some(directory) => vec![common::proto::kompress::companies::CompanyDirectory::try_from(directory)
            .ok().filter(|directory| *directory != common::proto::kompress::companies::CompanyDirectory::Unspecified)
            .ok_or("Invalid company directory")?],
        None => tokio::time::timeout(Duration::from_secs(10), client.list_company_sources(ListCompanySourcesRequest {
            profile_name: profile_name.clone(),
        }))
            .await
            .map_err(|_| "Company lookup timed out".to_string())?
            .map_err(crate::commands::command_error)?,
    };
    // Directories are searched side by side; a slow or failing one must not hide the others.
    let mut searches = tokio::task::JoinSet::new();
    for (index, directory) in directories.into_iter().enumerate() {
        let (client, profile_name, query) = (client.clone(), profile_name.clone(), query.clone());
        searches.spawn(async move {
            let result = tokio::time::timeout(Duration::from_secs(10), search_company_directory(client, profile_name, directory, query))
                .await
                .unwrap_or_else(|_| Err("Company lookup timed out".to_string()));
            (index, result)
        });
    }
    let mut results = Vec::new();
    while let Some(joined) = searches.join_next().await {
        results.push(joined.map_err(crate::commands::command_error)?);
    }
    results.sort_by_key(|(index, _)| *index);
    let mut merged = SearchCompaniesResponse::default();
    let mut first_error = None;
    let mut any_succeeded = false;
    for (_, result) in results {
        match result {
            Ok(response) => {
                any_succeeded = true;
                merged.suggestions = merge_suggestions(merged.suggestions, response.suggestions);
                merged.registry_unavailable |= response.registry_unavailable;
            }
            Err(error) => {
                merged.registry_unavailable = true;
                first_error.get_or_insert(error);
            }
        }
    }
    if let (false, Some(error)) = (any_succeeded, first_error) {
        return Err(error);
    }
    serde_json::to_value(&merged).map_err(crate::commands::command_error)
}

async fn search_company_directory(
    mut client: crate::grpc::GrpcClient,
    profile_name: String,
    directory: common::proto::kompress::companies::CompanyDirectory,
    query: String,
) -> Result<common::proto::kompress::companies::SearchCompaniesResponse, String> {
    use common::company_registry::{RegistryClient, merge_suggestions, validate_key};
    use common::proto::kompress::companies::{
        CompanyDirectory, RegistryLookup, SearchCompaniesRequest, SearchCompaniesResponse,
    };
    use std::time::Duration;
    let direct = async {
        if directory == CompanyDirectory::Manual {
            return Ok(SearchCompaniesResponse::default());
        }
        RegistryClient::new(Duration::from_millis(1500))?
            .search(directory, &query)
            .await
    };
    let saved = client.search_companies(SearchCompaniesRequest {
        profile_name: profile_name.clone(),
        query: query.clone(),
        directory: directory.into(),
        registry_lookup: RegistryLookup::SavedOnly.into(),
    });
    let (direct, saved) = tokio::join!(direct, saved);
    let mut response = saved.map_err(crate::commands::command_error)?;
    let unavailable = match direct {
        Ok(remote) => {
            response.suggestions = merge_suggestions(response.suggestions, remote.suggestions);
            remote.registry_unavailable
        }
        Err(_) => true,
    };
    response.registry_unavailable = unavailable;
    if unavailable {
        match client
            .search_companies(SearchCompaniesRequest {
                profile_name,
                query,
                directory: directory.into(),
                registry_lookup: RegistryLookup::Fallback.into(),
            })
            .await
        {
            Ok(fallback) => {
                response.suggestions =
                    merge_suggestions(response.suggestions, fallback.suggestions);
                response.registry_unavailable = fallback.registry_unavailable;
            }
            Err(_) if !response.suggestions.is_empty() => response.registry_unavailable = true,
            Err(error) => return Err(crate::commands::command_error(error)),
        }
    }
    for suggestion in &response.suggestions {
        let key = suggestion
            .key
            .as_ref()
            .ok_or("Company response is missing its key")?;
        if !directory.allows(validate_key(key)?) || suggestion.details.is_none() {
            return Err("Invalid company suggestion".into());
        }
    }
    Ok(response)
}

#[tauri::command]
pub async fn select_company(
    state: State<'_, AppState>,
    profile_name: String,
    source: i32,
    id: String,
    preview: common::proto::kompress::companies::CompanyDetails,
) -> Result<serde_json::Value, String> {
    use common::proto::kompress::companies::{CompanyDirectory, CompanyKey, SelectCompanyRequest};
    let key = CompanyKey { source, id };
    let directory = CompanyDirectory::from_source(common::company_registry::validate_key(&key)?)
        .ok_or("Invalid company source")?;
    let mut client = {
        let guard = crate::state::lock_state(&state.grpc, "connection")?;
        guard.as_ref().ok_or("not connected")?.clone()
    };
    let response = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        client.select_company(SelectCompanyRequest {
            profile_name,
            directory: directory.into(),
            key: Some(key),
            preview: Some(preview),
        }),
    )
    .await
    .map_err(|_| "Company verification timed out".to_string())?
    .map_err(crate::commands::command_error)?;
    if response.details.is_none() {
        return Err("Company verification returned no details".into());
    }
    if !response.preview_changed && (response.id <= 0 || response.version <= 0) {
        return Err("Company verification returned no saved record".into());
    }
    Ok(
        serde_json::json!({ "id": response.id.to_string(), "version": response.version.to_string(), "details": response.details, "preview_changed": response.preview_changed }),
    )
}

fn registry_client(state: &AppState) -> Result<(
    common::proto::kompress::companies::companies_client::CompaniesClient<tonic::transport::Channel>,
    Option<String>,
), String> {
    let guard = crate::state::lock_state(&state.grpc, "connection")?;
    let client = guard.as_ref().ok_or("not connected")?;
    Ok((
        common::proto::kompress::companies::companies_client::CompaniesClient::new(client.channel.clone()),
        client.auth_token.clone(),
    ))
}

#[tauri::command]
pub async fn watch_company_updates(
    state: State<'_, AppState>,
    events: tauri::ipc::Channel<Option<common::proto::kompress::companies::CompanyUpdateSummary>>,
) -> Result<u32, String> {
    use common::proto::kompress::companies::WatchCompanyUpdatesRequest;
    use crate::commands::command_error;
    let (mut client, token) = registry_client(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), WatchCompanyUpdatesRequest {})
        .map_err(command_error)?;
    let mut stream = client.watch_company_updates(request).await.map_err(command_error)?.into_inner();
    let id = events.id();
    let mut streams = crate::state::lock_state(&state.company_streams, "company streams")?;
    streams.retain(|_, task| !task.is_finished());
    streams.insert(id, tokio::spawn(async move {
        while let Ok(Some(summary)) = stream.message().await {
            if events.send(Some(summary)).is_err() {
                return;
            }
        }
        let _ = events.send(None);
    }));
    Ok(id)
}

#[tauri::command]
pub fn stop_company_updates(state: State<'_, AppState>, id: u32) -> Result<(), String> {
    if let Some(task) = crate::state::lock_state(&state.company_streams, "company streams")?.remove(&id) {
        task.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn list_company_updates(
    state: State<'_, AppState>,
    target: common::proto::kompress::companies::CompanyLinkTarget,
    after_row_id: String,
) -> Result<serde_json::Value, String> {
    use common::proto::kompress::companies::ListCompanyUpdatesRequest;
    use crate::commands::command_error;
    let (mut client, token) = registry_client(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), ListCompanyUpdatesRequest {
        target: Some(target),
        after_row_id: after_row_id.parse().map_err(command_error)?,
        page_size: 50,
    }).map_err(command_error)?;
    let page = client.list_company_updates(request).await.map_err(command_error)?.into_inner();
    let mut updates = Vec::with_capacity(page.updates.len());
    for update in page.updates {
        // Keep the entire approval token opaque so JS never rounds 64-bit IDs or revisions.
        let proposal = update.proposal.as_ref().map(serde_json::to_string).transpose().map_err(command_error)?;
        let mut link = serde_json::to_value(update.link.ok_or("Missing company link")?).map_err(command_error)?;
        super::record::stringify_link_versions(&mut link);
        updates.push(serde_json::json!({
            "rowId": update.row_id.to_string(), "source": update.source,
            "outcome": update.outcome, "link": link, "proposal": proposal,
            "requiresImpactReview": update.requires_impact_review,
        }));
    }
    Ok(serde_json::json!({ "updates": updates, "next": page.next_after_row_id.to_string() }))
}

#[tauri::command]
pub async fn preview_company_update(
    state: State<'_, AppState>,
    target: common::proto::kompress::companies::CompanyLinkTarget,
    proposal: String,
    expected_affected_profiles: Vec<String>,
) -> Result<serde_json::Value, String> {
    use common::proto::kompress::companies::PreviewCompanyUpdateRequest;
    use crate::commands::command_error;
    let (mut client, token) = registry_client(&state)?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), PreviewCompanyUpdateRequest {
        target: Some(target),
        proposal: Some(serde_json::from_str(&proposal).map_err(command_error)?),
        expected_affected_profiles,
    }).map_err(command_error)?;
    let preview = client.preview_company_update(request).await.map_err(command_error)?.into_inner();
    super::record::change_preview_json(preview)
}

#[derive(serde::Deserialize)]
pub struct RegistryApproval {
    proposal: String,
    expected_affected_profiles: Vec<String>,
    keep_current: bool,
    preview_token: String,
}

#[tauri::command]
pub async fn apply_company_updates(
    state: State<'_, AppState>,
    target: common::proto::kompress::companies::CompanyLinkTarget,
    approvals: Vec<RegistryApproval>,
) -> Result<Vec<serde_json::Value>, String> {
    use common::proto::kompress::companies::{ApplyCompanyUpdatesRequest, CompanyUpdateApproval};
    use crate::commands::command_error;
    let (mut client, token) = registry_client(&state)?;
    let approvals = approvals.into_iter().map(|approval| {
        Ok(CompanyUpdateApproval {
            proposal: Some(serde_json::from_str(&approval.proposal).map_err(command_error)?),
            expected_affected_profiles: approval.expected_affected_profiles,
            keep_current: approval.keep_current,
            preview_token: approval.preview_token,
        })
    }).collect::<Result<Vec<_>, String>>()?;
    let request = kompress_app::transport::authenticated_request(token.as_deref(), ApplyCompanyUpdatesRequest {
        target: Some(target), approvals,
    }).map_err(command_error)?;
    let response = client.apply_company_updates(request).await.map_err(command_error)?.into_inner();
    Ok(response.results.into_iter().map(|result| serde_json::json!({
        "rowId": result.row_id.to_string(), "outcome": result.outcome, "error": result.error_message,
    })).collect())
}

#[cfg(test)]
mod filter_tests {
    use super::*;

    #[test]
    fn saved_search_hits_keep_distinct_int64_versions() {
        use common::proto::kompress::search::{SearchResponse, search_response::Hit};
        let response = search_response_json(SearchResponse {
            hits: [i64::MAX - 1, i64::MAX].into_iter().map(|version_number| Hit {
                id: i64::MAX, version_number, is_saved_version: true, ..Default::default()
            }).collect(),
        }).unwrap();
        assert_eq!(response["hits"][0]["id"], i64::MAX.to_string());
        assert_eq!(response["hits"][0]["version_number"], (i64::MAX - 1).to_string());
        assert_eq!(response["hits"][1]["version_number"], i64::MAX.to_string());
    }

    #[test]
    fn tagged_fields_convert_to_separate_constraints() {
        let fields: Vec<SearchFieldInput> = serde_json::from_value(serde_json::json!([
            { "kind": "column", "column": "code", "value": " A ", "exact": true, "display": "Code A" },
            { "kind": "column", "column": "name", "value": " smith ", "exact": false },
            { "kind": "linked", "column": "customer", "value": " Alice " },
            { "kind": "child", "table": "lines", "column": "invoice", "value": " widget " },
            { "kind": "column", "column": "code", "value": " ", "exact": false },
            { "kind": "linked", "column": "customer", "value": "\t" },
            { "kind": "child", "table": "lines", "column": "invoice", "value": "\n" }
        ])).unwrap();
        let (must, linked, children) = field_constraints(&fields);
        assert_eq!(must.len(), 2);
        assert_eq!(must[0].column, "code");
        assert_eq!(must[0].query, "A");
        assert_eq!(must[0].mode, common::proto::kompress::search::MatchMode::Exact as i32);
        assert_eq!(must[1].mode, common::proto::kompress::search::MatchMode::Fuzzy as i32);
        assert_eq!(linked.len(), 1);
        assert_eq!(linked[0].link_column, "customer");
        assert_eq!(linked[0].query, "Alice");
        assert_eq!(children.len(), 1);
        assert_eq!(children[0].child_table, "lines");
        assert_eq!(children[0].link_column, "invoice");
        assert_eq!(children[0].query, "widget");
        assert!(serde_json::from_value::<SearchFieldInput>(serde_json::json!({
            "kind": "unknown", "column": "code", "value": "A"
        })).is_err());
    }
}
