use crate::state::AppState;
use common::proto::kompress::{
    backup::{
        BackupType, CreateDatabaseRequest, DatabaseInfo, DatabaseRequest,
        GetOperationStatusRequest, PgBackRestSettings, RestoreDatabaseRequest, StartBackupRequest,
        backup_service_client::BackupServiceClient,
    },
    common::Empty,
};
use kompress_app::transport::authenticated_request;
use std::{net::IpAddr, path::PathBuf};
use tauri::State;

fn connection(
    state: &State<'_, AppState>,
) -> Result<(tonic::transport::Channel, String, String), String> {
    let endpoint = crate::state::lock_state(&state.endpoint, "endpoint")?.clone();
    let grpc = crate::state::lock_state(&state.grpc, "connection")?;
    let client = grpc.as_ref().ok_or("not connected")?;
    let token = client.auth_token.clone().ok_or("not authenticated")?;
    Ok((client.channel.clone(), token, endpoint))
}

fn operation_json(
    operation: common::proto::kompress::backup::BackupOperationResponse,
) -> serde_json::Value {
    serde_json::json!({
      "operation_id": operation.operation_id,
      "kind": operation.kind,
      "status": operation.status,
      "message": operation.message,
      "output": operation.output,
      "started_at": operation.started_at,
      "finished_at": operation.finished_at,
      "artifact_path": operation.artifact_path,
      "artifact_sha256": operation.artifact_sha256,
    })
}

pub(super) fn pgbackrest_settings_json(settings: PgBackRestSettings) -> serde_json::Value {
    serde_json::json!({
      "enabled": settings.enabled,
      "repository_path": settings.repository_path,
      "stanza": settings.stanza,
      "retention_full": settings.retention_full,
    })
}

#[tauri::command]
pub async fn disable_pgbackrest(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let response = BackupServiceClient::new(channel)
        .disable_pg_back_rest(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(pgbackrest_settings_json(response))
}

#[tauri::command]
pub async fn start_pgbackrest_setup(
    state: State<'_, AppState>,
    repository_path: String,
    stanza: String,
    retention_full: u32,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let response = BackupServiceClient::new(channel)
        .start_pg_back_rest_setup(
            authenticated_request(
                Some(&token),
                PgBackRestSettings {
                    enabled: false,
                    repository_path,
                    stanza,
                    retention_full,
                },
            )
            .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(operation_json(response))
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
      "state": database.state,
      "empty": database.empty,
      "error": database.error,
    })
}

pub(super) fn endpoint_is_local(endpoint: &str) -> bool {
    let authority = endpoint
        .split_once("://")
        .map_or(endpoint, |(_, authority)| authority)
        .split('/')
        .next()
        .unwrap_or_default();
    let host = if let Some(bracketed) = authority.strip_prefix('[') {
        bracketed.split(']').next().unwrap_or_default()
    } else {
        authority.split(':').next().unwrap_or_default()
    };
    host.eq_ignore_ascii_case("localhost")
        || host.trim_end_matches('.').eq_ignore_ascii_case("localhost")
        || host
            .parse::<IpAddr>()
            .is_ok_and(|address| address.is_loopback())
}

#[tauri::command]
pub async fn start_backup(
    state: State<'_, AppState>,
    backup_type: String,
) -> Result<serde_json::Value, String> {
    let kind = match backup_type.as_str() {
        "full" => BackupType::Full,
        "diff" => BackupType::Diff,
        "incr" => BackupType::Incr,
        _ => return Err("Backup type must be full, diff, or incr".into()),
    };
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let operation = client
        .start_backup(
            authenticated_request(
                Some(&token),
                StartBackupRequest {
                    backup_type: kind as i32,
                },
            )
            .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(operation_json(operation))
}

#[tauri::command]
pub async fn start_backup_check(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let operation = client
        .start_check(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(operation_json(operation))
}

#[tauri::command]
pub async fn start_database_dump(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let operation = client
        .start_dump(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(operation_json(operation))
}

#[tauri::command]
pub async fn get_backup_operation(
    state: State<'_, AppState>,
    operation_id: String,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let operation = client
        .get_operation_status(
            authenticated_request(Some(&token), GetOperationStatusRequest { operation_id })
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(operation_json(operation))
}

#[tauri::command]
pub async fn list_server_databases(
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let response = client
        .list_databases(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(serde_json::json!({
      "mode": response.mode,
      "databases": response.databases.into_iter().map(database_json).collect::<Vec<_>>(),
    }))
}

#[tauri::command]
pub async fn create_server_database(
    state: State<'_, AppState>,
    database_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let database = client
        .create_database(
            authenticated_request(Some(&token), CreateDatabaseRequest { database_name })
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(database_json(database))
}

#[tauri::command]
pub async fn run_server_database_migrations(
    state: State<'_, AppState>,
    database_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let database = client
        .run_database_migrations(
            authenticated_request(Some(&token), DatabaseRequest { database_name })
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    state.table_structures.clear();
    Ok(database_json(database))
}

#[tauri::command]
pub async fn list_server_database_dumps(
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let response = client
        .list_database_dumps(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    Ok(serde_json::json!(
        response
            .dumps
            .into_iter()
            .map(|dump| serde_json::json!({
              "file_name": dump.file_name,
              "size_bytes": dump.size_bytes,
              "modified_at": dump.modified_at,
              "readable": dump.readable,
              "permissions": dump.permissions,
              "owner": dump.owner,
            }))
            .collect::<Vec<_>>()
    ))
}

#[tauri::command]
pub async fn copy_local_dump_to_server_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<serde_json::Value, String> {
    let (channel, token, endpoint) = connection(&state)?;
    if !cfg!(feature = "full-embed") || !endpoint_is_local(&endpoint) {
        return Err("Local dump copying is only available in a full-embed client connected to its local server. Copy the file into the remote server's PG_DUMP_DIR instead.".into());
    }

    let source = PathBuf::from(&path);
    let file_name = source
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| name.ends_with(".dump"))
        .ok_or("Select a file whose name ends in .dump")?
        .to_owned();
    let metadata = tokio::fs::metadata(&source)
        .await
        .map_err(|error| format!("Failed to inspect selected dump: {error}"))?;
    if !metadata.is_file() {
        return Err("The selected dump is not a regular file".into());
    }
    if metadata.len() == 0 {
        return Err("The selected dump is empty".into());
    }

    let mut client = BackupServiceClient::new(channel);
    let backup_info = client
        .get_backup_info(
            authenticated_request(Some(&token), Empty {})
                .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    if backup_info.dump_directory.is_empty() {
        return Err("The server did not expose PG_DUMP_DIR for this account".into());
    }
    if !backup_info.dump_directory_exists || !backup_info.dump_directory_writable {
        return Err(format!(
            "The server dump directory is not writable: {}",
            backup_info.dump_directory
        ));
    }

    let destination = PathBuf::from(&backup_info.dump_directory).join(&file_name);
    let mut source_file = tokio::fs::File::open(&source)
        .await
        .map_err(|error| format!("Failed to open selected dump: {error}"))?;
    let mut destination_file = tokio::fs::OpenOptions::new()
    .write(true)
    .create_new(true)
    .open(&destination)
    .await
    .map_err(|error| {
      if error.kind() == std::io::ErrorKind::AlreadyExists {
        format!("A dump named '{file_name}' already exists in PG_DUMP_DIR. Select it from the server list or rename the local file.")
      } else {
        format!("Failed to create {}: {error}", destination.display())
      }
    })?;
    let size_bytes = match tokio::io::copy(&mut source_file, &mut destination_file).await {
        Ok(size) => size,
        Err(error) => {
            drop(destination_file);
            let _ = tokio::fs::remove_file(&destination).await;
            return Err(format!("Failed to copy dump into PG_DUMP_DIR: {error}"));
        }
    };
    if let Err(error) = destination_file.sync_all().await {
        drop(destination_file);
        let _ = tokio::fs::remove_file(&destination).await;
        return Err(format!(
            "Failed to finish writing dump into PG_DUMP_DIR: {error}"
        ));
    }

    Ok(serde_json::json!({
      "file_name": file_name,
      "size_bytes": size_bytes,
    }))
}

#[tauri::command]
pub async fn restore_server_database(
    state: State<'_, AppState>,
    database_name: String,
    dump_file_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token, _) = connection(&state)?;
    let mut client = BackupServiceClient::new(channel);
    let database = client
        .restore_database(
            authenticated_request(
                Some(&token),
                RestoreDatabaseRequest {
                    database_name,
                    dump_file_name,
                },
            )
            .map_err(crate::commands::command_error)?,
        )
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    state.table_structures.clear();
    Ok(database_json(database))
}
