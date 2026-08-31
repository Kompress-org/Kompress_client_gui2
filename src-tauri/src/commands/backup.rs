use crate::state::AppState;
use common::proto::komp_ac::{
  backup::{
    BackupType, CreateDatabaseRequest, DatabaseInfo, DatabaseRequest,
    GetOperationStatusRequest, RestoreDatabaseRequest, StartBackupRequest,
    backup_service_client::BackupServiceClient,
  },
  common::Empty,
};
use komp_app::transport::authenticated_request;
use tauri::State;

fn connection(state: &State<'_, AppState>) -> Result<(tonic::transport::Channel, String, String), String> {
  let endpoint = state.endpoint.lock().unwrap().clone();
  let grpc = state.grpc.lock().unwrap();
  let client = grpc.as_ref().ok_or("not connected")?;
  let token = client.auth_token.clone().ok_or("not authenticated")?;
  Ok((client.channel.clone(), token, endpoint))
}

fn operation_json(operation: common::proto::komp_ac::backup::BackupOperationResponse) -> serde_json::Value {
  serde_json::json!({
    "operation_id": operation.operation_id,
    "kind": operation.kind,
    "status": operation.status,
    "message": operation.message,
    "output": operation.output,
    "started_at_unix_seconds": operation.started_at_unix_seconds,
    "finished_at_unix_seconds": operation.finished_at_unix_seconds,
    "artifact_path": operation.artifact_path,
    "artifact_sha256": operation.artifact_sha256,
  })
}

fn database_json(database: DatabaseInfo) -> serde_json::Value {
  serde_json::json!({
    "database_name": database.database_name,
    "active": database.active,
    "connectable": database.connectable,
    "size_bytes": database.size_bytes,
    "applied_migrations": database.applied_migrations,
    "pending_migrations": database.pending_migrations,
    "migration_dirty": database.migration_dirty,
    "application_database": database.application_database,
    "status": database.status,
    "empty": database.empty,
  })
}

#[tauri::command]
pub async fn get_server_health(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token, endpoint) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let response = client
    .get_backup_info(authenticated_request(Some(&token), Empty {})
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(serde_json::json!({
    "endpoint": endpoint,
    "server_version": response.server_version,
    "database_name": response.database_name,
    "database_healthy": response.database_healthy,
    "search_healthy": response.search_healthy,
    "ecb_healthy": response.ecb_healthy,
    "ecb_status": response.ecb_status,
    "backup_healthy": response.success,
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

#[tauri::command]
pub async fn start_backup(state: State<'_, AppState>, backup_type: String) -> Result<serde_json::Value, String> {
  let kind = match backup_type.as_str() {
    "full" => BackupType::Full,
    "diff" => BackupType::Diff,
    "incr" => BackupType::Incr,
    _ => return Err("Backup type must be full, diff, or incr".into()),
  };
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let operation = client
    .start_backup(authenticated_request(Some(&token), StartBackupRequest { backup_type: kind as i32 })
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(operation_json(operation))
}

#[tauri::command]
pub async fn start_backup_check(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let operation = client
    .start_check(authenticated_request(Some(&token), Empty {})
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(operation_json(operation))
}

#[tauri::command]
pub async fn start_database_dump(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let operation = client
    .start_dump(authenticated_request(Some(&token), Empty {})
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(operation_json(operation))
}

#[tauri::command]
pub async fn get_backup_operation(state: State<'_, AppState>, operation_id: String) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let operation = client
    .get_operation_status(authenticated_request(Some(&token), GetOperationStatusRequest { operation_id })
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(operation_json(operation))
}

#[tauri::command]
pub async fn list_server_databases(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let response = client
    .list_databases(authenticated_request(Some(&token), Empty {})
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(serde_json::json!({
    "mode": response.mode,
    "databases": response.databases.into_iter().map(database_json).collect::<Vec<_>>(),
  }))
}

#[tauri::command]
pub async fn create_server_database(state: State<'_, AppState>, database_name: String) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let database = client
    .create_database(authenticated_request(Some(&token), CreateDatabaseRequest { database_name })
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(database_json(database))
}

#[tauri::command]
pub async fn run_server_database_migrations(state: State<'_, AppState>, database_name: String) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let database = client
    .run_database_migrations(authenticated_request(Some(&token), DatabaseRequest { database_name })
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(database_json(database))
}

#[tauri::command]
pub async fn list_server_database_dumps(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let response = client
    .list_database_dumps(authenticated_request(Some(&token), Empty {})
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(serde_json::json!(response.dumps.into_iter().map(|dump| serde_json::json!({
    "file_name": dump.file_name,
    "size_bytes": dump.size_bytes,
    "modified_at_unix_seconds": dump.modified_at_unix_seconds,
    "readable": dump.readable,
    "permissions": dump.permissions,
    "owner": dump.owner,
  })).collect::<Vec<_>>()))
}

#[tauri::command]
pub async fn restore_server_database(state: State<'_, AppState>, database_name: String, dump_file_name: String) -> Result<serde_json::Value, String> {
  let (channel, token, _) = connection(&state)?;
  let mut client = BackupServiceClient::new(channel);
  let database = client
    .restore_database(authenticated_request(Some(&token), RestoreDatabaseRequest { database_name, dump_file_name })
      .map_err(|error| format!("{error:#}"))?)
    .await
    .map_err(|error| error.to_string())?
    .into_inner();
  Ok(database_json(database))
}
