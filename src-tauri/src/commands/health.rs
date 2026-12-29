use crate::state::AppState;
use common::proto::kompress::{
    backup::{backup_service_client::BackupServiceClient, CompanyFeed, CompanySyncState, CompanySyncStep}, common::Empty,
    search::SearchIndexOperation, search::search_health_client::SearchHealthClient,
};
use kompress_app::transport::authenticated_request;
use tauri::State;

#[tauri::command]
pub async fn get_server_health(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token, endpoint) = {
        let endpoint = crate::state::lock_state(&state.endpoint, "endpoint")?.clone();
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        let token = client.auth_token.clone().ok_or("not authenticated")?;
        (client.channel.clone(), token, endpoint)
    };
    let mut search_client = SearchHealthClient::new(channel.clone());
    let search = search_client
        .get_health(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    let mut backup_client = BackupServiceClient::new(channel);
    let response = backup_client
        .get_backup_info(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    let local_dump_copy_available =
        cfg!(feature = "full-embed") && super::backup::endpoint_is_local(&endpoint);
    let search_errors = search
        .errors
        .into_iter()
        .map(|error| {
            let operation = match SearchIndexOperation::try_from(error.operation) {
                Ok(operation @ (SearchIndexOperation::Upsert | SearchIndexOperation::Delete)) => {
                    operation
                }
                _ => {
                    return Err(format!(
                        "Invalid search-index operation: {}",
                        error.operation
                    ));
                }
            };
            Ok(serde_json::json!({
              "job_id": error.job_id.to_string(),
              "profile_name": error.profile_name,
              "table_name": error.table_name,
              "row_id": error.row_id.to_string(),
              "operation": operation as i32,
              "attempts": error.attempts,
              "last_error": error.last_error,
            }))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let company_status = |status: common::proto::kompress::backup::CompanySyncStatus| -> Result<serde_json::Value, String> {
        let feeds = status.feeds.into_iter().map(|feed| {
            let kind = match CompanyFeed::try_from(feed.feed) {
                Ok(CompanyFeed::Rpo) => "rpo",
                Ok(CompanyFeed::Vat) => "vat",
                Ok(CompanyFeed::Tax) => "tax",
                Ok(CompanyFeed::CzFile) => "cz_file",
                Ok(CompanyFeed::CzChanges) => "cz_changes",
                Ok(CompanyFeed::CzLegalForms) => "cz_legal_forms",
                _ => return Err(format!("Invalid company feed: {}", feed.feed)),
            };
            let progress = feed.progress.map(|progress| {
                let step = match CompanySyncStep::try_from(progress.step) {
                    Ok(CompanySyncStep::FullExport) => "full_export",
                    Ok(CompanySyncStep::DailyFiles) => "daily_files",
                    Ok(CompanySyncStep::TaxList) => "tax_list",
                    Ok(CompanySyncStep::CzFile) => "cz_file",
                    Ok(CompanySyncStep::CzChanges) => "cz_changes",
                    _ => return Err(format!("Invalid company sync step: {}", progress.step)),
                };
                Ok::<_, String>(serde_json::json!({
                    "step": step, "done": progress.done, "total": progress.total,
                    "started_at": progress.started_at,
                }))
            }).transpose()?;
            Ok(serde_json::json!({
                "feed": kind, "data_date": feed.data_date, "full_export_on": feed.full_export_on,
                "succeeded_at": feed.succeeded_at, "failed_at": feed.failed_at, "error": feed.error,
                "records": feed.records, "lookup_rows": feed.lookup_rows, "removed": feed.removed,
                "unnamed": feed.unnamed, "invalid": feed.invalid, "ambiguous": feed.ambiguous,
                "unreadable": feed.unreadable,
                "unreadable_records": feed.unreadable_records.into_iter().map(|record| serde_json::json!({
                    "rpo_id": record.rpo_id.to_string(), "exported_on": record.exported_on, "error": record.error,
                })).collect::<Vec<_>>(),
                "progress": progress, "last_batch": feed.last_batch,
            }))
        }).collect::<Result<Vec<_>, String>>()?;
        let state = match CompanySyncState::try_from(status.state) {
            Ok(CompanySyncState::Ok) => "ok",
            Ok(CompanySyncState::Working) => "working",
            Ok(CompanySyncState::NotLoaded) => "not_loaded",
            Ok(CompanySyncState::Stuck) => "stuck",
            Ok(CompanySyncState::Failed) => "failed",
            Ok(CompanySyncState::Outdated) => "outdated",
            Ok(CompanySyncState::Unreadable) => "unreadable",
            Ok(CompanySyncState::Unavailable) => "unavailable",
            _ => return Err(format!("Invalid company sync state: {}", status.state)),
        };
        Ok::<_, String>(serde_json::json!({
            "state": state, "feeds": feeds, "last_activity_at": status.last_activity_at, "error": status.error,
        }))
    };
    let sk_companies = response.sk_companies.map(&company_status).transpose()?;
    let cz_companies = response.cz_companies.map(&company_status).transpose()?;
    Ok(serde_json::json!({
      "endpoint": endpoint,
      "local_dump_copy_available": local_dump_copy_available,
      "server_version": response.server_version,
      "database_name": response.database_name,
      "database_healthy": response.database_healthy,
      "archive_transfers": response.archive_transfers.map(|status| serde_json::json!({
          "database_name": status.database_name,
          "healthy": status.healthy,
          "pending": status.pending,
          "oldest_age_seconds": status.oldest_age_seconds,
          "last_error": status.last_error,
      })),
      "search_enabled": search.enabled,
      "search_ready": search.ready,
      "search_healthy": search.healthy,
      "search_pending_jobs": search.pending_jobs,
      "search_retrying_jobs": search.retrying_jobs,
      "search_errors": search_errors,
      "ecb_healthy": response.ecb_healthy,
      "ecb_status": response.ecb_status,
      "sk_companies": sk_companies,
      "cz_companies": cz_companies,
      "backup_healthy": response.success,
      "pgbackrest_enabled": response.pgbackrest_enabled,
      "pgbackrest_settings": response.pgbackrest_settings.map(super::backup::pgbackrest_settings_json),
      "backup_output": response.output,
      "dump_directory": response.dump_directory,
      "dump_directory_exists": response.dump_directory_exists,
      "dump_directory_readable": response.dump_directory_readable,
      "dump_directory_writable": response.dump_directory_writable,
      "dump_directory_permissions": response.dump_directory_permissions,
      "dump_directory_owner": response.dump_directory_owner,
      "postgres_data_directory": response.postgres_data_directory,
      "database_user": response.database_user,
      "database_owner": response.database_owner,
      "database_user_owns_database": response.database_user_owns_database,
      "database_user_can_connect": response.database_user_can_connect,
      "database_user_can_create_database": response.database_user_can_create_database,
      "database_default_tablespace": response.database_default_tablespace,
    }))
}
