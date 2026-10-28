use crate::state::AppState;
use common::proto::komp_ac::{
    backup::backup_service_client::BackupServiceClient, common::Empty,
    search::SearchIndexOperation, search::search_health_client::SearchHealthClient,
};
use komp_app::transport::authenticated_request;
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
    Ok(serde_json::json!({
      "endpoint": endpoint,
      "local_dump_copy_available": local_dump_copy_available,
      "server_version": response.server_version,
      "database_name": response.database_name,
      "database_healthy": response.database_healthy,
      "search_enabled": search.enabled,
      "search_ready": search.ready,
      "search_healthy": search.healthy,
      "search_pending_jobs": search.pending_jobs,
      "search_retrying_jobs": search.retrying_jobs,
      "search_errors": search_errors,
      "ecb_healthy": response.ecb_healthy,
      "ecb_status": response.ecb_status,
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
