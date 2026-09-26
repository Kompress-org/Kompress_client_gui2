use crate::state::AppState;
use tauri::State;

pub(crate) fn search_response_json(response: common::proto::komp_ac::search::SearchResponse) -> Result<serde_json::Value, String> {
  let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
  if let Some(hits) = value.get_mut("hits").and_then(serde_json::Value::as_array_mut) {
    for hit in hits {
      let id = hit.get("id").and_then(serde_json::Value::as_i64);
      if let (Some(id), Some(object)) = (id, hit.as_object_mut()) {
        object.insert("id".to_owned(), serde_json::Value::String(id.to_string()));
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
  limit: Option<u32>,
  offset: Option<u32>,
) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.search(profile_name, table_name, free_query, vec![], limit, offset, None).await.map_err(crate::commands::command_error)?;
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
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let response = client.search_table(common::proto::komp_ac::search2::Search2Request {
    profile_name,
    table_name,
    column_filters: vec![],
    text_query: Some(text_query),
    limit,
    order_by: Some("id".to_owned()),
    order_desc: Some(false),
  }).await.map_err(crate::commands::command_error)?;
  let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
  if let Some(hits) = value.get_mut("hits").and_then(serde_json::Value::as_array_mut) {
    for hit in hits {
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
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let response = client.search_table(common::proto::komp_ac::search2::Search2Request {
    profile_name,
    table_name,
    column_filters: vec![common::proto::komp_ac::search2::ColumnFilter {
      column_name,
      filter_type: common::proto::komp_ac::search2::FilterType::Equals as i32,
      value,
      value2: None,
    }],
    text_query: None,
    limit,
    order_by: Some("id".to_owned()),
    order_desc: Some(false),
  }).await.map_err(crate::commands::command_error)?;
  let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
  if let Some(hits) = value.get_mut("hits").and_then(serde_json::Value::as_array_mut) {
    for hit in hits {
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
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let scope = match version_scope {
    1 => common::proto::komp_ac::search::SearchVersionScope::Archived,
    2 => common::proto::komp_ac::search::SearchVersionScope::All,
    _ => common::proto::komp_ac::search::SearchVersionScope::Current,
  };
  let resp = client.search_versions(profile_name, table_name, free_query, limit, offset, scope).await.map_err(crate::commands::command_error)?;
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
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let resp = client.search_journals(profile_name, name_query, page_size, page_token).await.map_err(crate::commands::command_error)?;
  let mut value = serde_json::to_value(resp).map_err(crate::commands::command_error)?;
  if let Some(journals) = value.get_mut("journals").and_then(serde_json::Value::as_array_mut) {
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
pub async fn search_companies(state: State<'_, AppState>, profile_name: String, query: String) -> Result<serde_json::Value, String> {
  use common::company_registry::RegistryClient;
  use common::proto::komp_ac::companies::{CompanySource, RegistryLookup, SearchCompaniesRequest};
  use std::time::Duration;
  let mut client = {
    let guard = state.grpc.lock().unwrap();
    guard.as_ref().ok_or("not connected")?.clone()
  };
  let lookup = async {
    let direct = async {
      RegistryClient::new(Duration::from_millis(1500))?.search(&query).await
    };
    let saved = client.search_companies(SearchCompaniesRequest {
      profile_name: profile_name.clone(), query: query.clone(), registry_lookup: RegistryLookup::SavedOnly.into(),
    });
    let (direct, saved) = tokio::join!(direct, saved);
    let mut response = saved.map_err(crate::commands::command_error)?;
    match direct {
      Ok(remote) => {
        for suggestion in remote {
          if let Some(existing) = response.suggestions.iter_mut().find(|saved| saved.key == suggestion.key) {
            *existing = suggestion;
          } else {
            response.suggestions.push(suggestion);
          }
        }
      }
      Err(_) => {
        match client.search_companies(SearchCompaniesRequest {
          profile_name, query, registry_lookup: RegistryLookup::Fallback.into(),
        }).await {
          Ok(fallback) => response = fallback,
          Err(_) if !response.suggestions.is_empty() => response.registry_unavailable = true,
          Err(error) => return Err(crate::commands::command_error(error)),
        }
      }
    }
    let mut value = serde_json::to_value(&response).map_err(crate::commands::command_error)?;
    for (item, suggestion) in value["suggestions"].as_array_mut().ok_or("Invalid company response")?.iter_mut().zip(&response.suggestions) {
      let key = suggestion.key.ok_or("Company response is missing its key")?;
      let source = CompanySource::try_from(key.source).map_err(crate::commands::command_error)?;
      if source == CompanySource::Unspecified || key.id <= 0 || suggestion.details.is_none() {
        return Err("Invalid company suggestion".into());
      }
      item["key"]["id"] = serde_json::Value::String(key.id.to_string());
    }
    Ok(value)
  };
  tokio::time::timeout(Duration::from_secs(10), lookup).await.map_err(|_| "Company lookup timed out".to_string())?
}

#[tauri::command]
pub async fn select_company(
  state: State<'_, AppState>, profile_name: String, source: i32, id: String,
  preview: common::proto::komp_ac::companies::CompanyDetails,
) -> Result<serde_json::Value, String> {
  use common::proto::komp_ac::companies::{CompanyKey, CompanySource, SelectCompanyRequest};
  let source = CompanySource::try_from(source).map_err(crate::commands::command_error)?;
  if source == CompanySource::Unspecified { return Err("Invalid company source".into()); }
  let id: i64 = id.parse().map_err(crate::commands::command_error)?;
  if id <= 0 { return Err("Invalid company ID".into()); }
  let mut client = {
    let guard = state.grpc.lock().unwrap();
    guard.as_ref().ok_or("not connected")?.clone()
  };
  let response = tokio::time::timeout(std::time::Duration::from_secs(10), client.select_company(SelectCompanyRequest {
    profile_name, key: Some(CompanyKey { source: source.into(), id }), preview: Some(preview),
  })).await.map_err(|_| "Company verification timed out".to_string())?.map_err(crate::commands::command_error)?;
  if response.details.is_none() { return Err("Company verification returned no details".into()); }
  if !response.preview_changed && response.id <= 0 { return Err("Company verification returned no saved record".into()); }
  Ok(serde_json::json!({ "id": response.id.to_string(), "details": response.details, "preview_changed": response.preview_changed }))
}
