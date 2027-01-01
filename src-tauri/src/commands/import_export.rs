use crate::state::AppState;
use anyhow::{Context, Result};
use common::proto::kompress::table_structure::TableStructureResponse;
use kompress_app::csv::{CsvRecordReader, csv_writer};
use kompress_app::import_export::{
    CSV_EXPORT_PREVIEW_ROW_LIMIT, CSV_IMPORT_PREVIEW_ROW_LIMIT, ExportTable, ImportHeader,
    ImportTable, MAX_EXPORT_POSITION, export_column_header_row, export_table_header_row,
    exportable_columns, maximum_export_row_count, parse_target_tables, profile_header_row,
    resolve_import_target_from_reader, resolve_import_row_currencies, row_to_table_data, validate_output_filename,
};
use std::fs::File;
use std::path::{Path, PathBuf};
use tauri::State;

fn all_columns(schema: &TableStructureResponse) -> Vec<String> {
    schema
        .columns
        .iter()
        .filter(|c| c.name != "created_at" && c.child_reference.is_none())
        .map(|c| c.name.clone())
        .collect()
}
// ---------------------------------------------------------------------------
// helpers for Tauri grpc access
// ---------------------------------------------------------------------------
fn get_client(
    state: &State<AppState>,
) -> Result<(tonic::transport::Channel, Option<String>), String> {
    let g = crate::state::lock_state(&state.grpc, "connection")?;
    let c = g.as_ref().ok_or("not connected: run login first")?;
    Ok((c.channel.clone(), c.auth_token.clone()))
}
fn export_base(downloads: Option<&Path>, documents: Option<&Path>, home: &Path) -> PathBuf {
    downloads.or(documents).unwrap_or(home).to_path_buf()
}

fn default_output_dir() -> PathBuf {
    let base = directories::UserDirs::new().map(|dirs| {
        export_base(dirs.download_dir(), dirs.document_dir(), dirs.home_dir())
    });
    // Downloads and Documents can still be available without a profile folder.
    #[cfg(windows)]
    let base = base
        .or_else(dirs_sys::known_folder_downloads)
        .or_else(dirs_sys::known_folder_documents);
    base.or_else(|| crate::storage::state_dir().ok())
        .unwrap_or_else(std::env::temp_dir)
        .join("kompress_exports")
}

// ---------------------------------------------------------------------------
// import helpers
// ---------------------------------------------------------------------------
const IMPORT_CHUNK_SIZE: usize = 1_000;

pub(super) fn csv_text(headers: &[&[String]], rows: &[Vec<String>]) -> Result<String> {
    let mut writer = csv_writer(Vec::new());
    for header in headers {
        if !header.is_empty() {
            writer.write_record(*header)?;
        }
    }
    for row in rows {
        writer.write_record(row)?;
    }
    Ok(String::from_utf8(writer.into_inner()?)?)
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn preview_csv(
    state: State<'_, AppState>,
    path: String,
) -> Result<serde_json::Value, String> {
    if path.trim().is_empty() {
        return Err("CSV path is required".into());
    }
    let (channel, token) = get_client(&state)?;
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let path_clone = path.clone();
    let file = File::open(path.trim())
        .map_err(|e| format!("Failed to open CSV '{}': {e}", path.trim()))?;
    let mut reader = CsvRecordReader::new(file);
    let profile_tree = client
        .get_profile_tree()
        .await
        .map_err(crate::commands::command_error)?;
    let resolved =
        resolve_import_target_from_reader(&profile_tree, &mut client, "", &[], &mut reader)
            .await
            .map_err(crate::commands::command_error)?;
    let table_headers = resolved.header.table_headers;
    let columns = resolved.header.columns;
    let mut rows: Vec<Vec<String>> = Vec::new();
    while rows.len() < CSV_IMPORT_PREVIEW_ROW_LIMIT {
        match reader
            .next_record()
            .map_err(crate::commands::command_error)?
        {
            Some(r) => rows.push(r),
            None => break,
        }
    }
    let profile_header = profile_header_row(&resolved.profile_name);
    let csv = csv_text(&[&profile_header, &table_headers, &columns], &rows)
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({
        "path": path_clone,
        "csv": csv,
        "profile_header": profile_header,
        "table_headers": table_headers,
        "headers": columns,
        "columns": columns,
        "rows": rows,
        "total_preview_rows": rows.len(),
        "tables": resolved.tables.iter().map(|t| t.name.clone()).collect::<Vec<_>>(),
        "profile": resolved.profile_name,
    }))
}

#[tauri::command]
pub async fn import_csv(
    state: State<'_, AppState>,
    path: String,
) -> Result<serde_json::Value, String> {
    if path.trim().is_empty() {
        return Err("CSV path is required".into());
    }
    let (channel, token) = get_client(&state)?;
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let file = File::open(path.trim())
        .map_err(|e| format!("Failed to open CSV '{}': {e}", path.trim()))?;
    let mut reader = CsvRecordReader::new(file);
    let profile_tree = client
        .get_profile_tree()
        .await
        .map_err(crate::commands::command_error)?;
    let resolved =
        resolve_import_target_from_reader(&profile_tree, &mut client, "", &[], &mut reader)
            .await
            .map_err(crate::commands::command_error)?;
    let profile_name = resolved.profile_name;
    let tables = resolved.tables;
    let header = resolved.header;
    let import_id = client
        .begin_table_data_import(profile_name.clone())
        .await
        .map_err(crate::commands::command_error)?
        .import_id;
    let mut rows_imported: usize = 0;
    let mut chunk: Vec<Vec<String>> = Vec::with_capacity(IMPORT_CHUNK_SIZE);
    loop {
        let row = match reader
            .next_record()
            .map_err(crate::commands::command_error)?
        {
            Some(r) => r,
            None => break,
        };
        chunk.push(row);
        if chunk.len() >= IMPORT_CHUNK_SIZE {
            let n = chunk.len();
            if let Err(e) = stage_chunk(
                &mut client,
                &import_id,
                &profile_name,
                &tables,
                &header,
                std::mem::take(&mut chunk),
            )
            .await
            {
                let _ = client.abort_table_data_import(import_id.clone()).await;
                return Err(crate::commands::command_error(e));
            }
            rows_imported += n;
        }
    }
    if !chunk.is_empty() {
        let n = chunk.len();
        if let Err(e) = stage_chunk(
            &mut client,
            &import_id,
            &profile_name,
            &tables,
            &header,
            std::mem::take(&mut chunk),
        )
        .await
        {
            let _ = client.abort_table_data_import(import_id.clone()).await;
            return Err(crate::commands::command_error(e));
        }
        rows_imported += n;
    }
    let committed = match client.commit_table_data_import(import_id.clone()).await {
        Ok(v) => v,
        Err(e) => {
            let _ = client.abort_table_data_import(import_id.clone()).await;
            return Err(crate::commands::command_error(e));
        }
    };
    Ok(serde_json::json!({
        "imported": path,
        "profile": profile_name,
        "tables": tables.iter().map(|t| t.name.clone()).collect::<Vec<_>>(),
        "rows_imported": rows_imported,
        "inserted_rows": committed.inserted_rows,
        "success": committed.success,
        "import_id": import_id,
    }))
}

async fn stage_chunk(
    client: &mut crate::grpc::GrpcClient,
    import_id: &str,
    profile_name: &str,
    tables: &[ImportTable],
    header: &ImportHeader,
    rows: Vec<Vec<String>>,
) -> Result<()> {
    for table in tables {
        let mut table_rows = Vec::with_capacity(rows.len());
        for row in &rows {
            let currencies = resolve_import_row_currencies(client, profile_name, table, header, row).await?;
            table_rows.push(row_to_table_data(table, header, row, &currencies)?);
        }
        let req = common::proto::kompress::tables_data::StageTableDataImportRequest {
            import_id: import_id.to_string(),
            table_name: table.name.clone(),
            rows: table_rows,
            expected_table_revision: table.revision,
        };
        client
            .stage_table_data_import(req)
            .await
            .with_context(|| format!("Failed to stage chunk for table '{}'", table.name))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn preview_export(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    include_system: Option<bool>,
) -> Result<serde_json::Value, String> {
    let target_tables = parse_target_tables(&table_name);
    if profile_name.trim().is_empty() || target_tables.is_empty() {
        return Err("profile and table are required for export preview".into());
    }
    let include_system_columns = include_system.unwrap_or(false);
    let (channel, token) = get_client(&state)?;
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let mut tables_meta = Vec::new();
    for tname in &target_tables {
        let schema = client
            .get_table_structure(profile_name.clone(), tname.clone())
            .await
            .map_err(crate::commands::command_error)?;
        let cols = if include_system_columns {
            all_columns(&schema)
        } else {
            exportable_columns(&schema)
        };
        let count = client
            .get_table_data_count(profile_name.clone(), tname.clone())
            .await
            .map_err(crate::commands::command_error)?;
        if count > MAX_EXPORT_POSITION {
            return Err(format!(
                "Cannot preview {} rows from '{}': limit is {}",
                count, tname, MAX_EXPORT_POSITION
            ));
        }
        tables_meta.push(ExportTable {
            name: tname.clone(),
            columns: cols,
            count,
        });
    }
    let max_count = maximum_export_row_count(&tables_meta);
    let mut rows: Vec<Vec<String>> = Vec::new();
    for pos in 1..=max_count.min(CSV_EXPORT_PREVIEW_ROW_LIMIT) {
        let mut row: Vec<String> = Vec::new();
        for table in &tables_meta {
            if pos > table.count {
                row.extend(std::iter::repeat_n(String::new(), table.columns.len()));
                continue;
            }
            let resp = client
                .get_table_data_by_position(profile_name.clone(), table.name.clone(), pos as i32)
                .await
                .map_err(crate::commands::command_error)?;
            for column in &table.columns {
                row.push(resp.data.get(column).cloned().unwrap_or_default());
            }
        }
        rows.push(row);
    }
    let columns = export_column_header_row(&tables_meta);
    let table_headers: Vec<String> = if tables_meta.len() > 1 {
        export_table_header_row(&tables_meta)
    } else {
        Vec::new()
    };
    let csv = csv_text(&[&table_headers, &columns], &rows)
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({
        "profile": profile_name,
        "table": table_name,
        "tables": target_tables,
        "table_headers": table_headers,
        "columns": columns,
        "headers": columns,
        "rows": rows,
        "csv": csv,
        "total_rows": max_count,
    }))
}

#[tauri::command]
pub async fn export_csv(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    directory: String,
    filename: String,
    include_system: Option<bool>,
) -> Result<serde_json::Value, String> {
    let target_tables = parse_target_tables(&table_name);
    if profile_name.trim().is_empty() || target_tables.is_empty() {
        return Err("profile and table are required for export".into());
    }
    if profile_name.trim().is_empty() {
        return Err("profile is required".into());
    }
    let include_system_columns = include_system.unwrap_or(false);
    let (channel, token) = get_client(&state)?;
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;

    let mut tables = Vec::new();
    for tname in &target_tables {
        let schema = client
            .get_table_structure(profile_name.clone(), tname.clone())
            .await
            .map_err(crate::commands::command_error)?;
        let cols = if include_system_columns {
            all_columns(&schema)
        } else {
            exportable_columns(&schema)
        };
        let count = client
            .get_table_data_count(profile_name.clone(), tname.clone())
            .await
            .map_err(crate::commands::command_error)?;
        if count > MAX_EXPORT_POSITION {
            return Err(format!(
                "Cannot export {} rows from '{}': row positions limited to {}",
                count, tname, MAX_EXPORT_POSITION
            ));
        }
        tables.push(ExportTable {
            name: tname.clone(),
            columns: cols,
            count,
        });
    }
    let max_count = maximum_export_row_count(&tables);

    // resolve output path — non-overwriting safe export (create_new guard)
    let dir = if directory.trim().is_empty() {
        default_output_dir()
    } else {
        PathBuf::from(directory.trim())
    };
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create export directory '{}': {e}", dir.display()))?;
    validate_output_filename(&filename).map_err(crate::commands::command_error)?;
    let path = dir.join(&filename);
    if path.exists() {
        return Err(format!(
            "Refusing to overwrite existing file '{}'",
            path.display()
        ));
    }

    let file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| format!("Failed to create export file '{}': {e}", path.display()))?;
    let mut writer = csv_writer(file);
    let multi_table = tables.len() > 1;
    if multi_table {
        writer.write_record(export_table_header_row(&tables)).map_err(crate::commands::command_error)?;
    }
    writer.write_record(export_column_header_row(&tables)).map_err(crate::commands::command_error)?;
    for position in 1..=max_count {
        let pos_i32 = i32::try_from(position)
            .map_err(|_| format!("Row position {} exceeds supported range", position))?;
        let mut values: Vec<String> = Vec::new();
        for table in &tables {
            if position > table.count {
                values.extend(std::iter::repeat_n(String::new(), table.columns.len()));
                continue;
            }
            let resp = client
                .get_table_data_by_position(profile_name.clone(), table.name.clone(), pos_i32)
                .await
                .map_err(crate::commands::command_error)?;
            values.extend(
                table
                    .columns
                    .iter()
                    .map(|column| resp.data.get(column).cloned().unwrap_or_default()),
            );
        }
        writer.write_record(values).map_err(crate::commands::command_error)?;
    }
    writer
        .flush()
        .map_err(|e| format!("Failed to finish export file '{}': {e}", path.display()))?;

    Ok(
        serde_json::json!({"path": path.to_string_lossy(), "rows": max_count, "tables": tables.len()}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_prefer_downloads_then_documents_then_home() {
        let downloads = Path::new("Downloads");
        let documents = Path::new("Documents");
        let home = Path::new("Home");
        assert_eq!(export_base(Some(downloads), Some(documents), home), downloads);
        assert_eq!(export_base(None, Some(documents), home), documents);
        assert_eq!(export_base(None, None, home), home);
    }
}
