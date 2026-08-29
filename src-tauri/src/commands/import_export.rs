use crate::state::AppState;
use anyhow::{Context, Result, anyhow, bail};
use common::proto::komp_ac::tables_data::TableDataImportRow;
use common::proto::komp_ac::table_structure::TableStructureResponse;
use common::proto::google::protobuf::{NullValue, Value, value::Kind};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use tauri::State;

// ---------------------------------------------------------------------------
// CSV helpers – verbatim port of `client-gui/src/pages/import_export/common/csv.rs`
// ---------------------------------------------------------------------------
struct CsvRecordReader<R> {
    reader: R,
    buffer: String,
}
impl<R: BufRead> CsvRecordReader<R> {
    fn new(reader: R) -> Self { Self { reader, buffer: String::new() } }
    fn next_record(&mut self) -> Result<Option<Vec<String>>> {
        self.buffer.clear();
        let mut line = String::new();
        loop {
            line.clear();
            let bytes = self.reader.read_line(&mut line)?;
            if bytes == 0 {
                if self.buffer.is_empty() { return Ok(None); }
                break;
            }
            self.buffer.push_str(&line);
            if csv_record_complete(&self.buffer) { break; }
        }
        Ok(Some(parse_csv_record(self.buffer.trim_end_matches(['\r','\n']))?))
    }
}
fn csv_record_complete(record: &str) -> bool {
    let mut in_quotes = false;
    let mut chars = record.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '"' {
            if in_quotes && chars.peek() == Some(&'"') { let _ = chars.next(); } else { in_quotes = !in_quotes; }
        }
    }
    !in_quotes
}
fn parse_csv_record(record: &str) -> Result<Vec<String>> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = record.chars().peekable();
    let mut in_quotes = false;
    while let Some(ch) = chars.next() {
        match ch {
            '"' if in_quotes && chars.peek() == Some(&'"') => { current.push('"'); let _ = chars.next(); }
            '"' => in_quotes = !in_quotes,
            ',' if !in_quotes => { fields.push(current); current = String::new(); }
            _ => current.push(ch),
        }
    }
    if in_quotes { bail!("CSV record has unterminated quote"); }
    fields.push(current);
    Ok(fields)
}
fn write_csv_record(writer: &mut impl Write, fields: &[String]) -> Result<()> {
    for (i, field) in fields.iter().enumerate() {
        if i > 0 { writer.write_all(b",")?; }
        let needs = field.contains([',','"','\n','\r']);
        if needs {
            writer.write_all(b"\"")?;
            writer.write_all(field.replace('"', "\"\"").as_bytes())?;
            writer.write_all(b"\"")?;
        } else { writer.write_all(field.as_bytes())?; }
    }
    writer.write_all(b"\n")?;
    Ok(())
}

// ---------------------------------------------------------------------------
// schema helpers – port of `common/schema.rs` + `data_converter.rs` bits
// ---------------------------------------------------------------------------
fn exportable_columns(schema: &TableStructureResponse) -> Vec<String> {
    schema.columns.iter()
        .filter(|c| !c.is_primary_key && c.name != "id" && c.name != "deleted" && c.name != "created_at" && c.name != "row_revision")
        .map(|c| c.name.clone()).collect()
}
fn all_columns(schema: &TableStructureResponse) -> Vec<String> {
    schema.columns.iter().filter(|c| c.name != "created_at").map(|c| c.name.clone()).collect()
}
const BOOLEAN_VOCAB: &str = "must be one of true/t/yes/y/1 or false/f/no/n/0, in any case";
fn parse_bool(raw: &str) -> Option<bool> {
    match raw.to_ascii_lowercase().as_str() {
        "true"|"t"|"yes"|"y"|"1" => Some(true),
        "false"|"f"|"no"|"n"|"0" => Some(false),
        _ => None,
    }
}
fn csv_value_to_proto(raw: &str, data_type: &str) -> Result<Value> {
    if raw.is_empty() { return Ok(Value{ kind: Some(Kind::NullValue(NullValue::NullValue as i32)) }); }
    let norm = data_type.to_ascii_uppercase();
    let kind = if norm == "BOOLEAN" || norm == "BOOL" {
        match parse_bool(raw) { Some(v) => Kind::BoolValue(v), None => bail!("Invalid boolean value '{}': {}", raw, BOOLEAN_VOCAB) }
    } else if matches!(norm.as_str(), "BIGINT"|"INT8"|"BIGSERIAL") {
        let v = raw.parse::<i64>().with_context(|| format!("Invalid 64-bit integer '{}'", raw))?;
        Kind::StringValue(v.to_string())
    } else if matches!(norm.as_str(), "INTEGER"|"INT"|"INT4"|"SERIAL") {
        let v = raw.parse::<i32>().with_context(|| format!("Invalid 32-bit integer '{}'", raw))?;
        Kind::NumberValue(f64::from(v))
    } else if common::decimal::is_decimal_data_type(&norm) {
        let d = common::decimal::parse_decimal_exact(raw).map_err(|e| anyhow!("Invalid decimal '{}': {}", raw, e))?;
        Kind::StringValue(d.to_string())
    } else { Kind::StringValue(raw.to_string()) };
    Ok(Value{ kind: Some(kind) })
}

// ---------------------------------------------------------------------------
// helpers for Tauri grpc access
// ---------------------------------------------------------------------------
fn get_client(state: &State<AppState>) -> Result<(tonic::transport::Channel, Option<String>), String> {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected: run login first")?;
    Ok((c.channel.clone(), c.auth_token.clone()))
}
fn sanitise(name: &str) -> String {
    name.chars().map(|c| if c.is_ascii_alphanumeric() || matches!(c,'.'|'-'|'_' ) { c } else { '_' }).collect()
}
fn default_output_dir() -> PathBuf {
    dirs::download_dir().or_else(dirs::document_dir).or_else(dirs::home_dir).unwrap_or_else(std::env::temp_dir).join("komp_ac_exports")
}

// ---------------------------------------------------------------------------
// import helpers
// ---------------------------------------------------------------------------
#[derive(Debug)]
struct ImportTable {
    name: String,
    columns: Vec<String>,
    type_map: HashMap<String, String>,
    link_columns: HashSet<String>,
    revision: i64,
}
#[derive(Debug)]
struct ImportHeader { table_headers: Vec<String>, columns: Vec<String> }

const IMPORT_CHUNK_SIZE: usize = 1_000;
const PREVIEW_ROW_LIMIT: usize = 10;

fn parse_target_tables(s: &str) -> Vec<String> { s.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect() }

async fn load_import_tables_for_profile(profile: String, client: &mut crate::grpc::GrpcClient, names: &[String]) -> Result<Vec<ImportTable>> {
    let mut out = Vec::new();
    for name in names {
        let descriptor = client.get_table_import_descriptor(profile.clone(), name.clone()).await
            .with_context(|| format!("Failed to load import descriptor for '{name}'"))?;
        let writable = descriptor.fields.iter().filter(|field| field.writable).collect::<Vec<_>>();
        out.push(ImportTable{
            name: name.clone(),
            columns: writable.iter().map(|field| field.name.clone()).collect(),
            type_map: writable.iter().map(|field| (field.name.clone(), field.storage_type.clone())).collect(),
            link_columns: writable.iter().filter(|field| field.link.is_some()).map(|field| field.name.clone()).collect(),
            revision: descriptor.table_revision,
        });
    }
    Ok(out)
}
fn profile_header_row(profile: &str) -> Vec<String> { vec![profile.to_string()] }
fn table_header_row(tables: &[ImportTable]) -> Vec<String> {
    tables.iter().flat_map(|t| std::iter::repeat_n(t.name.clone(), t.columns.len())).collect()
}
fn column_header_row(tables: &[ImportTable]) -> Vec<String> {
    tables.iter().flat_map(|t| t.columns.clone()).collect()
}
fn parse_profile_header(row: &[String]) -> Option<String> {
    if row.len()==1 && !row[0].trim().is_empty() { Some(row[0].trim().to_string()) } else { None }
}
fn candidate_profiles<'a>(tree: &'a common::proto::komp_ac::table_definition::ProfileTreeResponse, sel: &str) -> Result<Vec<&'a common::proto::komp_ac::table_definition::profile_tree_response::Profile>> {
    if sel.is_empty() { return Ok(tree.profiles.iter().collect()); }
    let v = tree.profiles.iter().filter(|p| p.name==sel).collect::<Vec<_>>();
    if v.is_empty() { bail!("Selected profile '{}' is not available", sel); }
    Ok(v)
}
fn profile_has_tables(profile: &common::proto::komp_ac::table_definition::profile_tree_response::Profile, names: &[String]) -> bool {
    names.iter().all(|n| profile.tables.iter().any(|t| &t.name==n))
}
fn consecutive_table_names(values: &[String]) -> Vec<String> {
    let mut names = Vec::new();
    for v in values {
        if v.is_empty() { return Vec::new(); }
        if names.last()!=Some(v) { names.push(v.clone()); }
    }
    names
}
fn read_second_header<'a, R: BufRead>(second: &'a mut Option<Vec<String>>, reader: &mut CsvRecordReader<R>) -> Result<&'a Vec<String>> {
    if second.is_none() {
        *second = Some(reader.next_record()?.ok_or_else(|| anyhow!("CSV is missing the column header row"))?);
    }
    Ok(second.as_ref().unwrap())
}
fn match_selected_header<R: BufRead>(first: &[String], second: &mut Option<Vec<String>>, tables: &[ImportTable], reader: &mut CsvRecordReader<R>) -> Result<Option<ImportHeader>> {
    if tables.len()==1 {
        if first==table_header_row(tables).as_slice() {
            let s = read_second_header(second, reader)?;
            return Ok((s==&column_header_row(tables)).then(|| ImportHeader{ table_headers: first.to_vec(), columns: s.clone() }));
        }
        return Ok((first==&column_header_row(tables)).then(|| ImportHeader{ table_headers: Vec::new(), columns: first.to_vec() }));
    }
    if first!=table_header_row(tables).as_slice() { return Ok(None); }
    let s = read_second_header(second, reader)?;
    Ok((s==&column_header_row(tables)).then(|| ImportHeader{ table_headers: first.to_vec(), columns: s.clone() }))
}
async fn infer_multi_table_header<R: BufRead>(profile: String, client: &mut crate::grpc::GrpcClient, prof: &common::proto::komp_ac::table_definition::profile_tree_response::Profile, first: &[String], second: &mut Option<Vec<String>>, reader: &mut CsvRecordReader<R>) -> Result<Option<(Vec<ImportTable>, ImportHeader)>> {
    let names = consecutive_table_names(first);
    if names.is_empty() || !profile_has_tables(prof, &names) { return Ok(None); }
    let tables = load_import_tables_for_profile(profile, client, &names).await?;
    if first!=table_header_row(&tables).as_slice() { return Ok(None); }
    let s = read_second_header(second, reader)?;
    if s!=&column_header_row(&tables) { return Ok(None); }
    Ok(Some((tables, ImportHeader{ table_headers: first.to_vec(), columns: s.clone() })))
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn preview_csv(state: State<'_, AppState>, path: String) -> Result<serde_json::Value, String> {
    if path.trim().is_empty() { return Err("CSV path is required".into()); }
    let (channel, token) = get_client(&state)?;
    let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
    client.auth_token = token;
    let path_clone = path.clone();
    let file = File::open(path.trim()).map_err(|e| format!("Failed to open CSV '{}': {e}", path.trim()))?;
    let mut reader = CsvRecordReader::new(BufReader::new(file));
    // fetch profile tree if needed for header disambiguation
    let mut profile_tree = client.get_profile_tree().await.map_err(|e| format!("{e:#}"))?;
    // try to resolve import target from reader (mirrors `resolve_import_target_from_reader`)
    // For standalone preview we allow unknown profile: just show raw rows if header doesn't map
    let mut first = reader.next_record().map_err(|e| format!("{e:#}"))?.ok_or("CSV file is empty")?;
    let mut table_headers: Vec<String> = Vec::new();
    let mut columns: Vec<String> = Vec::new();
    let mut resolved_profile = String::new();
    let mut tables: Vec<ImportTable> = Vec::new();
    // detect profile header
    let mut second: Option<Vec<String>> = None;
    if let Some(profile) = parse_profile_header(&first) {
        resolved_profile = profile;
        first = reader.next_record().map_err(|e| format!("{e:#}"))?.ok_or("CSV is missing table/column header after profile header")?;
    }
    // attempt to infer tables from headers
    let candidate_sel = resolved_profile.clone();
    let profiles = candidate_profiles(&profile_tree, candidate_sel.trim()).unwrap_or_else(|_| profile_tree.profiles.iter().collect());
    let mut candidates: Vec<(String, Vec<ImportTable>, ImportHeader)> = Vec::new();
    for prof in profiles {
        // try multi-table inference
        if let Ok(Some((tbls, hdr))) = infer_multi_table_header(prof.name.clone(), &mut client, prof, &first, &mut second, &mut reader).await {
            candidates.push((prof.name.clone(), tbls, hdr));
        }
        for t in &prof.tables {
            if let Ok(tbls) = load_import_tables_for_profile(prof.name.clone(), &mut client, &vec![t.name.clone()]).await {
                if let Ok(Some(hdr)) = match_selected_header(&first, &mut second, &tbls, &mut reader) {
                    candidates.push((prof.name.clone(), tbls, hdr));
                }
            }
        }
    }
    if candidates.len()==1 {
        let (p, t, h) = candidates.remove(0);
        resolved_profile = p; tables = t; table_headers = h.table_headers; columns = h.columns;
    } else if !candidates.is_empty() {
        // ambiguous – keep first as fallback preview
        table_headers = Vec::new(); columns = first.clone();
    } else {
        // no mapping matched – show raw header as columns
        table_headers = Vec::new(); columns = first.clone();
    }
    let mut rows: Vec<Vec<String>> = Vec::new();
    while rows.len() < PREVIEW_ROW_LIMIT {
        match reader.next_record().map_err(|e| format!("{e:#}"))? { Some(r) => rows.push(r), None => break }
    }
    let profile_header = if resolved_profile.is_empty() { Vec::new() } else { profile_header_row(&resolved_profile) };
    // also expose raw lines for legacy frontend that expects `lines`
    let mut lines: Vec<String> = Vec::new();
    if !profile_header.is_empty() { lines.push(profile_header.join(",")); }
    if !table_headers.is_empty() { lines.push(table_headers.join(",")); }
    if !columns.is_empty() { lines.push(columns.join(",")); }
    for r in &rows { lines.push(r.join(",")); }
    Ok(serde_json::json!({
        "path": path_clone,
        "lines": lines,
        "profile_header": profile_header,
        "table_headers": table_headers,
        "headers": columns,
        "columns": columns,
        "rows": rows,
        "total_preview_rows": rows.len(),
        "tables": tables.iter().map(|t| t.name.clone()).collect::<Vec<_>>(),
        "profile": resolved_profile,
    }))
}

#[tauri::command]
pub async fn import_csv(state: State<'_, AppState>, path: String) -> Result<serde_json::Value, String> {
    if path.trim().is_empty() { return Err("CSV path is required".into()); }
    let (channel, token) = get_client(&state)?;
    let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
    client.auth_token = token;
    // open and resolve (same logic as preview but we must exhaust header disambiguation properly)
    let file = File::open(path.trim()).map_err(|e| format!("Failed to open CSV '{}': {e}", path.trim()))?;
    let mut reader = CsvRecordReader::new(BufReader::new(file));
    let mut profile_tree = client.get_profile_tree().await.map_err(|e| format!("{e:#}"))?;
    let mut first = reader.next_record().map_err(|e| format!("{e:#}"))?.ok_or("CSV file is empty")?;
    let mut resolved_profile = String::new();
    if let Some(p) = parse_profile_header(&first) {
        resolved_profile = p;
        first = reader.next_record().map_err(|e| format!("{e:#}"))?.ok_or("CSV is missing table/column header after profile")?;
    }
    let mut second: Option<Vec<String>> = None;
    let profiles = candidate_profiles(&profile_tree, resolved_profile.trim()).map_err(|e| format!("{e:#}"))?;
    let mut candidates: Vec<(String, Vec<ImportTable>, ImportHeader)> = Vec::new();
    for prof in &profiles {
        if let Ok(Some((tbls, hdr))) = infer_multi_table_header(prof.name.clone(), &mut client, prof, &first, &mut second, &mut reader).await {
            candidates.push((prof.name.clone(), tbls, hdr));
        }
        for table in &prof.tables {
            let tbls = load_import_tables_for_profile(prof.name.clone(), &mut client, &vec![table.name.clone()]).await.map_err(|e| format!("{e:#}"))?;
            if let Ok(Some(hdr)) = match_selected_header(&first, &mut second, &tbls, &mut reader) {
                candidates.push((prof.name.clone(), tbls, hdr));
            }
        }
    }
    let (profile_name, tables, header) = match candidates.len() {
        0 => return Err("CSV header does not match any profile/table. Select a profile/table before importing or include a profile header row.".into()),
        1 => candidates.remove(0),
        _ => {
            let labels = candidates.iter().map(|(p, tbls, _)| format!("{}/{}", p, tbls.iter().map(|t| t.name.as_str()).collect::<Vec<_>>().join(","))).collect::<Vec<_>>();
            return Err(format!("CSV header is ambiguous. Matches: {}. Select profile/table before importing.", labels.join("; ")));
        }
    };
    let import_id = client.begin_table_data_import(profile_name.clone()).await.map_err(|e| format!("{e:#}"))?.import_id;
    let mut rows_imported: usize = 0;
    let mut chunk: Vec<Vec<String>> = Vec::with_capacity(IMPORT_CHUNK_SIZE);
    let mut staged_total: i64 = 0;
    loop {
        let row = match reader.next_record().map_err(|e| format!("{e:#}"))? {
            Some(r) => r, None => break
        };
        chunk.push(row);
        if chunk.len() >= IMPORT_CHUNK_SIZE {
            let n = chunk.len();
            if let Err(e) = stage_chunk(&mut client, &import_id, &tables, &header, std::mem::take(&mut chunk)).await {
                let _ = client.abort_table_data_import(import_id.clone()).await;
                return Err(format!("{e:#}"));
            }
            rows_imported += n;
            staged_total += n as i64;
        }
    }
    if !chunk.is_empty() {
        let n = chunk.len();
        if let Err(e) = stage_chunk(&mut client, &import_id, &tables, &header, std::mem::take(&mut chunk)).await {
            let _ = client.abort_table_data_import(import_id.clone()).await;
            return Err(format!("{e:#}"));
        }
        rows_imported += n;
        staged_total += n as i64;
    }
    let committed = match client.commit_table_data_import(import_id.clone()).await {
        Ok(v) => v,
        Err(e) => {
            let _ = client.abort_table_data_import(import_id.clone()).await;
            return Err(format!("{e:#}"));
        }
    };
    Ok(serde_json::json!({
        "imported": path,
        "profile": profile_name,
        "tables": tables.iter().map(|t| t.name.clone()).collect::<Vec<_>>(),
        "rows_imported": rows_imported,
        "inserted_rows": committed.inserted_rows,
        "success": committed.success,
    }))
}

fn row_to_table_data(table: &ImportTable, header: &ImportHeader, row: &[String]) -> Result<TableDataImportRow> {
    let mut data = HashMap::new();
    for (idx, col) in header.columns.iter().enumerate() {
        if let Some(tname) = header.table_headers.get(idx).filter(|s| !s.is_empty()) {
            if tname != &table.name { continue; }
        }
        if !table.columns.contains(col) { continue; }
        let dtype = match table.type_map.get(col) { Some(d) => d, None => continue };
        let raw = row.get(idx).map(String::as_str).unwrap_or("");
        let value = if table.link_columns.contains(col) && !raw.is_empty() {
            Value { kind: Some(Kind::StringValue(raw.to_string())) }
        } else {
            csv_value_to_proto(raw, dtype)?
        };
        data.insert(col.clone(), value);
    }
    Ok(TableDataImportRow{ data })
}
async fn stage_chunk(client: &mut crate::grpc::GrpcClient, import_id: &str, tables: &[ImportTable], header: &ImportHeader, rows: Vec<Vec<String>>) -> Result<()> {
    for table in tables {
        let table_rows = rows.iter().map(|r| row_to_table_data(table, header, r)).collect::<Result<Vec<_>>>()?;
        let req = common::proto::komp_ac::tables_data::StageTableDataImportRequest {
            import_id: import_id.to_string(),
            table_name: table.name.clone(),
            rows: table_rows,
            expected_table_revision: table.revision,
        };
        client.stage_table_data_import(req).await.with_context(|| format!("Failed to stage chunk for table '{}'", table.name))?;
    }
    Ok(())
}

const MAX_EXPORT_POSITION: u64 = i32::MAX as u64;

#[tauri::command]
pub async fn preview_export(state: State<'_, AppState>, profile_name: String, table_name: String, include_system: Option<bool>) -> Result<serde_json::Value, String> {
    let target_tables = parse_target_tables(&table_name);
    if profile_name.trim().is_empty() || target_tables.is_empty() {
        return Err("profile and table are required for export preview".into());
    }
    let include_system_columns = include_system.unwrap_or(false);
    let (channel, token) = get_client(&state)?;
    let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
    client.auth_token = token;
    let mut tables_meta: Vec<(String, Vec<String>, u64)> = Vec::new();
    for tname in &target_tables {
        let schema = client.get_table_structure(profile_name.clone(), tname.clone()).await.map_err(|e| format!("{e:#}"))?;
        let cols = if include_system_columns { all_columns(&schema) } else { exportable_columns(&schema) };
        let count = client.get_table_data_count(profile_name.clone(), tname.clone()).await.map_err(|e| format!("{e:#}"))?;
        if count > MAX_EXPORT_POSITION {
            return Err(format!("Cannot preview {} rows from '{}': limit is {}", count, tname, MAX_EXPORT_POSITION));
        }
        tables_meta.push((tname.clone(), cols, count));
    }
    let max_count = tables_meta.iter().map(|(_,_,c)| *c).max().unwrap_or(0);
    const PREVIEW_LIMIT: u64 = 20;
    let mut rows: Vec<Vec<String>> = Vec::new();
    for pos in 1..=max_count.min(PREVIEW_LIMIT) {
        let mut row: Vec<String> = Vec::new();
        for (tname, cols, count) in &tables_meta {
            if (pos as u64) > *count { row.extend(std::iter::repeat_n(String::new(), cols.len())); continue; }
            let resp = client.get_table_data_by_position(profile_name.clone(), tname.clone(), pos as i32).await.map_err(|e| format!("{e:#}"))?;
            for col in cols { row.push(resp.data.get(col).cloned().unwrap_or_default()); }
        }
        rows.push(row);
    }
    let columns: Vec<String> = tables_meta.iter().flat_map(|(_, cols, _)| cols.clone()).collect();
    let table_headers: Vec<String> = if tables_meta.len()>1 {
        tables_meta.iter().flat_map(|(name, cols, _)| std::iter::repeat_n(name.clone(), cols.len())).collect()
    } else { Vec::new() };
    let mut lines: Vec<String> = Vec::new();
    if !table_headers.is_empty() { lines.push(table_headers.join(",")); }
    lines.push(columns.join(","));
    for r in &rows { lines.push(r.join(",")); }
    Ok(serde_json::json!({
        "profile": profile_name,
        "table": table_name,
        "tables": target_tables,
        "table_headers": table_headers,
        "columns": columns,
        "headers": columns,
        "rows": rows,
        "lines": lines,
        "total_rows": max_count,
    }))
}

#[tauri::command]
pub async fn export_csv(state: State<'_, AppState>, profile_name: String, table_name: String, directory: String, filename: String, include_system: Option<bool>) -> Result<serde_json::Value, String> {
    let target_tables = parse_target_tables(&table_name);
    if profile_name.trim().is_empty() || target_tables.is_empty() {
        return Err("profile and table are required for export".into());
    }
    if profile_name.trim().is_empty() { return Err("profile is required".into()); }
    let include_system_columns = include_system.unwrap_or(false);
    let (channel, token) = get_client(&state)?;
    let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(|e| format!("{e:#}"))?;
    client.auth_token = token;

    // load export tables (schema + count) — mirrors export/logic.rs:load_export_tables
    let mut tables: Vec<(String, Vec<String>, u64)> = Vec::new();
    for tname in &target_tables {
        let schema = client.get_table_structure(profile_name.clone(), tname.clone()).await.map_err(|e| format!("{e:#}"))?;
        let cols = if include_system_columns { all_columns(&schema) } else { exportable_columns(&schema) };
        let count = client.get_table_data_count(profile_name.clone(), tname.clone()).await.map_err(|e| format!("{e:#}"))?;
        if count > MAX_EXPORT_POSITION {
            return Err(format!("Cannot export {} rows from '{}': row positions limited to {}", count, tname, MAX_EXPORT_POSITION));
        }
        tables.push((tname.clone(), cols, count));
    }
    let max_count = tables.iter().map(|(_,_,c)| *c).max().unwrap_or(0);

    // resolve output path — non-overwriting safe export (create_new guard)
    let dir = if directory.trim().is_empty() { default_output_dir() } else { PathBuf::from(directory.trim()) };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    if filename.trim().is_empty() { return Err("Filename is required".into()); }
    let safe = sanitise(filename.trim());
    if safe != filename.trim() { return Err(format!("Filename '{}' is not portable", filename)); }
    if Path::new(filename.trim()).components().count()!=1 { return Err("Filename must not contain a path".into()); }
    let path = dir.join(&safe);
    if path.exists() { return Err(format!("Refusing to overwrite existing file '{}'", path.display())); }

    // create file with exclusive guard then stream rows via write_csv_record (handles quoting)
    let file = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e| format!("Failed to create export file '{}': {e}", path.display()))?;
    let mut writer = std::io::BufWriter::new(file);
    let multi_table = tables.len() > 1;
    if multi_table {
        let header: Vec<String> = tables.iter().flat_map(|(name, cols, _)| std::iter::repeat_n(name.clone(), cols.len())).collect();
        write_csv_record(&mut writer, &header).map_err(|e| format!("{e:#}"))?;
    }
    let cols_header: Vec<String> = tables.iter().flat_map(|(_, cols, _)| cols.clone()).collect();
    write_csv_record(&mut writer, &cols_header).map_err(|e| format!("{e:#}"))?;
    for position in 1..=max_count {
        let pos_i32 = i32::try_from(position).map_err(|_| format!("Row position {} exceeds supported range", position))?;
        let mut values: Vec<String> = Vec::new();
        for (tname, cols, count) in &tables {
            if (position as u64) > *count {
                values.extend(std::iter::repeat_n(String::new(), cols.len()));
                continue;
            }
            let resp = client.get_table_data_by_position(profile_name.clone(), tname.clone(), pos_i32).await.map_err(|e| format!("{e:#}"))?;
            values.extend(cols.iter().map(|c| resp.data.get(c).cloned().unwrap_or_default()));
        }
        write_csv_record(&mut writer, &values).map_err(|e| format!("{e:#}"))?;
    }
    writer.flush().map_err(|e| e.to_string())?;

    let message = if multi_table {
        format!("Exported {} data row(s) from {} table(s) to {}", max_count, tables.len(), path.display())
    } else {
        format!("Exported {} row(s) to {}", max_count, path.display())
    };
    Ok(serde_json::json!({"path": path.to_string_lossy(), "message": message, "rows": max_count }))
}
