use common::field_type::{AccountingField, FieldType};
use crate::state::AppState;
use common::proto::kompress::table_structure::{
    GetTableImportDescriptorResponse, ImportFieldDescriptor,
};
use common::proto::kompress::tables_data::{import_link_match::By, ImportLinkMatch as ProtoLinkMatch, ImportReferenceMatch, TableDataImportRow};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, Ordering},
};
use std::time::{Duration, Instant};
use tauri::State;

const IMPORT_CHUNK_SIZE: usize = 1_000;
/// The preview shows this many rows from each end of the import.
const IMPORT_PREVIEW_EDGE_ROWS: usize = 10;
const FINISHED_JOB_RETENTION: Duration = Duration::from_secs(5 * 60);

#[derive(Clone, Default)]
pub struct ImportJobs {
    inner: Arc<Mutex<HashMap<String, ImportJob>>>,
    sequence: Arc<AtomicU64>,
}

struct ImportJob {
    profile_name: String,
    table_name: String,
    total_rows: usize,
    staged_rows: usize,
    inserted_rows: usize,
    started: Instant,
    finished: Option<Instant>,
    outcome: Option<ImportOutcome>,
}

enum ImportOutcome {
    Succeeded,
    Failed {
        problem: ImportProblem,
        csv_row: Option<usize>,
        failed_data: Vec<FailedImportValue>,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportProblem {
    title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    calculated_check: Option<serde_json::Value>,
    empty_inputs: Vec<String>,
    column: Option<String>,
    received: Option<String>,
    database: Option<String>,
    help: Option<String>,
    database_row: Option<ImportRowReference>,
    database_source: Option<String>,
    script: String,
    script_inputs: Vec<ImportScriptInput>,
}

impl ImportProblem {
    fn new(title: String) -> Self {
        Self { title, calculated_check: None, empty_inputs: Vec::new(), column: None, received: None, database: None, help: None, database_row: None, database_source: None, script: String::new(), script_inputs: Vec::new() }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportRowReference {
    profile_name: String,
    table: String,
    row_id: String,
    label: String,
    column: String,
}

impl From<common::proto::kompress::tables_data::ImportRowReference> for ImportRowReference {
    fn from(row: common::proto::kompress::tables_data::ImportRowReference) -> Self {
        Self { profile_name: row.profile_name, table: row.table_name, row_id: row.row_id.to_string(), label: row.label, column: row.column }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportScriptInput {
    table: String,
    column: String,
    value: String,
    row: Option<ImportRowReference>,
    aggregate: String,
    aggregated_rows: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct FailedImportValue {
    column: String,
    value: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProgress {
    id: String,
    profile_name: String,
    table_name: String,
    total_rows: usize,
    staged_rows: usize,
    inserted_rows: usize,
    percent: u64,
    elapsed_seconds: u64,
    rows_per_second: Option<u64>,
    remaining_seconds: Option<u64>,
    status: String,
    problem: Option<ImportProblem>,
    csv_row: Option<usize>,
    failed_data: Vec<FailedImportValue>,
}

#[derive(Debug)]
struct ImportValidationError {
    csv_row: usize,
    problem: ImportProblem,
    failed_data: Vec<FailedImportValue>,
}

impl ImportJobs {
    pub fn has_running(&self) -> bool {
        self.inner
            .lock()
            .map(|jobs| jobs.values().any(|job| job.outcome.is_none()))
            .unwrap_or(true)
    }

    fn purge_finished(jobs: &mut HashMap<String, ImportJob>) {
        let latest = jobs
            .iter()
            .max_by_key(|(_, job)| job.started)
            .map(|(id, _)| id.clone());
        jobs.retain(|id, job| {
            Some(id) == latest.as_ref()
                || job
                    .finished
                    .is_none_or(|finished| finished.elapsed() < FINISHED_JOB_RETENTION)
        });
    }

    fn start(&self, profile_name: String, table_name: String, total_rows: usize) -> Result<String, String> {
        let mut jobs = self
            .inner
            .lock()
            .map_err(|_| "Import progress state is unavailable".to_string())?;
        Self::purge_finished(&mut jobs);
        if jobs.values().any(|job| job.outcome.is_none()) {
            return Err(
                "An import is already running. Wait for it to finish before starting another one."
                    .into(),
            );
        }
        let timestamp = jiff::Timestamp::now().as_millisecond();
        let sequence = self.sequence.fetch_add(1, Ordering::Relaxed);
        let id = format!("desktop-{timestamp}-{sequence}");
        jobs.insert(
            id.clone(),
            ImportJob {
                profile_name,
                table_name,
                total_rows,
                staged_rows: 0,
                inserted_rows: 0,
                started: Instant::now(),
                finished: None,
                outcome: None,
            },
        );
        Ok(id)
    }

    fn advance(&self, id: &str, staged_rows: usize) {
        if let Ok(mut jobs) = self.inner.lock() {
            if let Some(job) = jobs.get_mut(id) {
                job.staged_rows = staged_rows.min(job.total_rows);
            }
        }
    }

    fn succeed(&self, id: &str, inserted_rows: usize) {
        if let Ok(mut jobs) = self.inner.lock() {
            if let Some(job) = jobs.get_mut(id) {
                job.staged_rows = job.total_rows;
                job.inserted_rows = inserted_rows;
                job.outcome = Some(ImportOutcome::Succeeded);
                job.finished = Some(Instant::now());
            }
        }
    }

    fn fail(
        &self,
        id: &str,
        problem: ImportProblem,
        csv_row: Option<usize>,
        failed_data: Vec<FailedImportValue>,
    ) {
        if let Ok(mut jobs) = self.inner.lock() {
            if let Some(job) = jobs.get_mut(id) {
                job.staged_rows = 0;
                job.inserted_rows = 0;
                job.outcome = Some(ImportOutcome::Failed {
                    problem,
                    csv_row,
                    failed_data,
                });
                job.finished = Some(Instant::now());
            }
        }
    }

    fn snapshot(&self, id: &str) -> Option<ImportProgress> {
        let mut jobs = self.inner.lock().ok()?;
        Self::purge_finished(&mut jobs);
        jobs.get(id).map(|job| progress_snapshot(id, job))
    }

    fn current(&self) -> Option<ImportProgress> {
        let mut jobs = self.inner.lock().ok()?;
        Self::purge_finished(&mut jobs);
        jobs.iter()
            .max_by_key(|(_, job)| job.started)
            .map(|(id, job)| progress_snapshot(id, job))
    }

    /// Forgets a finished import, and any before it, once its result was shown.
    fn dismiss(&self, id: &str) {
        if let Ok(mut jobs) = self.inner.lock() {
            let shown = jobs
                .get(id)
                .filter(|job| job.outcome.is_some())
                .map(|job| job.started);
            if let Some(shown) = shown {
                jobs.retain(|_, job| job.started > shown);
            }
        }
    }
}

fn progress_snapshot(id: &str, job: &ImportJob) -> ImportProgress {
    let elapsed = job.finished.unwrap_or_else(Instant::now).duration_since(job.started);
    let rows_per_second = (elapsed.as_secs_f64() > 0.0 && job.staged_rows > 0)
        .then(|| (job.staged_rows as f64 / elapsed.as_secs_f64()).round() as u64);
    let remaining_seconds = rows_per_second
        .filter(|rate| *rate > 0)
        .map(|rate| (job.total_rows.saturating_sub(job.staged_rows) as u64).div_ceil(rate));
    let (status, problem, csv_row, failed_data) = match &job.outcome {
        None => ("running", None, None, Vec::new()),
        Some(ImportOutcome::Succeeded) => ("succeeded", None, None, Vec::new()),
        Some(ImportOutcome::Failed {
            problem,
            csv_row,
            failed_data,
        }) => (
            "failed",
            Some(problem.clone()),
            *csv_row,
            failed_data.clone(),
        ),
    };
    ImportProgress {
        id: id.to_string(),
        profile_name: job.profile_name.clone(),
        table_name: job.table_name.clone(),
        total_rows: job.total_rows,
        staged_rows: job.staged_rows,
        inserted_rows: job.inserted_rows,
        percent: if job.total_rows == 0 {
            100
        } else {
            ((job.staged_rows * 100) / job.total_rows) as u64
        },
        elapsed_seconds: elapsed.as_secs(),
        rows_per_second,
        remaining_seconds,
        status: status.to_string(),
        problem,
        csv_row,
        failed_data,
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ImportDateFormat {
    YyyyMmDd,
    DdMmYyyy,
    YyMmDd,
    DdMmYy,
}

impl ImportDateFormat {
    fn pattern(self) -> &'static str {
        match self {
            Self::YyyyMmDd => "%Y-%m-%d",
            Self::DdMmYyyy => "%d-%m-%Y",
            Self::YyMmDd => "%y-%m-%d",
            Self::DdMmYy => "%d-%m-%y",
        }
    }
}

#[derive(Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ImportRowOrder {
    File,
    Reversed,
    Sorted {
        #[serde(rename = "destinationKey")]
        destination_key: String,
    },
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportMapping {
    destination_key: String,
    source_position: Option<usize>,
    default_value: Option<String>,
    link_match: Option<LinkMatch>,
}

#[derive(Clone, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum LinkMatch {
    Id,
    Display,
    Key,
    Column { column: String },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportSourceColumn {
    position: usize,
    name: String,
    example: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportDestinationColumn {
    key: String,
    name: String,
    logical_type: String,
    currency_choice: bool,
    sortable: bool,
    required: bool,
    required_by: Vec<String>,
    link: bool,
    module_reference: bool,
    link_target: String,
    link_display_columns: Vec<String>,
    link_match_columns: Vec<String>,
    verification: bool,
    verification_source: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportInspection {
    sources: Vec<ImportSourceColumn>,
    destinations: Vec<ImportDestinationColumn>,
    source_rows: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportPreview {
    columns: Vec<String>,
    rows: Vec<Vec<String>>,
    csv_rows: Vec<usize>,
    source_rows: usize,
    hidden_rows: usize,
    /// How many of `rows` come before the hidden ones.
    rows_before_hidden: usize,
    ignored_positions: Vec<usize>,
    empty_columns: Vec<String>,
    missing_required: Vec<String>,
    dates: Vec<ImportDate>,
    csv: String,
}

/// A day the import writes to a column, so the page can ask about one outside the accounting period.
#[derive(Serialize)]
struct ImportDate {
    label: String,
    value: String,
}

struct ImportSource {
    header: Vec<String>,
    rows: Vec<Vec<String>>,
}

struct PreparedImport {
    table_name: String,
    table_revision: i64,
    columns: Vec<String>,
    rows: Vec<Vec<String>>,
    csv_rows: Vec<usize>,
    ignored_positions: Vec<usize>,
    empty_columns: Vec<String>,
    missing_required: Vec<String>,
    fields: HashMap<String, ImportFieldDescriptor>,
    cell_kinds: HashMap<String, common::proto::kompress::common::CellKind>,
    field_types: HashMap<String, String>,
    currencies: HashMap<String, String>,
    money_columns: HashMap<String, common::proto::kompress::table_structure::TableColumn>,
    row_currencies: Vec<HashMap<String, String>>,
    link_matches: Vec<ProtoLinkMatch>,
    reference_match: ImportReferenceMatch,
    projection_verification_columns: HashSet<String>,
}

fn get_client(state: &State<AppState>) -> Result<crate::grpc::GrpcClient, String> {
    let guard = state
        .grpc
        .lock()
        .map_err(|_| "Connection state is unavailable".to_string())?;
    let current = guard.as_ref().ok_or("not connected: run login first")?;
    let mut client = crate::grpc::GrpcClient::from_channel(current.channel.clone())
        .map_err(crate::commands::command_error)?;
    client.auth_token = current.auth_token.clone();
    Ok(client)
}

#[tauri::command]
pub fn read_import_csv(path: String) -> Result<String, String> {
    if path.trim().is_empty() {
        return Err("CSV path is required".into());
    }
    std::fs::read_to_string(path.trim())
        .map_err(|error| format!("Failed to read CSV '{}': {error}", path.trim()))
}

#[tauri::command]
pub async fn inspect_import_csv(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    csv_data: String,
) -> Result<serde_json::Value, String> {
    require_target(&profile_name, &table_name, &csv_data)?;
    let source = read_import_source(&csv_data)?;
    let mut client = get_client(&state)?;
    let descriptor = client
        .get_table_import_descriptor(profile_name.clone(), table_name.clone())
        .await
        .map_err(crate::commands::command_error)?;
    let schema = client.get_table_structure(profile_name, table_name)
        .await.map_err(crate::commands::command_error)?;
    let destinations = importable_fields(&descriptor)
        .into_iter()
        .map(|field| ImportDestinationColumn {
            key: destination_key(field),
            name: field.name.clone(),
            logical_type: field.logical_type.clone(),
            currency_choice: schema.columns.iter().find(|column| column.name == field.name)
                .is_some_and(common::money_layout::is_editable_currency),
            sortable: schema.columns.iter().find(|column| column.name == field.name)
                .and_then(|column| {
                    let cell_kind = common::proto::kompress::common::CellKind::try_from(column.cell_kind).ok()?;
                    let field_type = FieldType::parse(&column.field_type).ok()?;
                    sort_kind(field, cell_kind, &field_type)
                }).is_some(),
            required: field.required,
            required_by: field.required_by.clone(),
            link: field.link.is_some(),
            module_reference: field.module_reference,
            link_target: field
                .link
                .as_ref()
                .map(|link| link.target_table_name.clone())
                .unwrap_or_default(),
            link_display_columns: field
                .link
                .as_ref()
                .map(|link| link.target_row_display_columns.clone())
                .unwrap_or_default(),
            link_match_columns: field
                .link
                .as_ref()
                .map(|link| link.target_match_columns.clone())
                .unwrap_or_default(),
            verification: is_projection_verification(field, &descriptor.fields),
            verification_source: field.generated_from.clone(),
        })
        .collect();
    let sources = source
        .header
        .iter()
        .enumerate()
        .map(|(index, name)| ImportSourceColumn {
            position: index + 1,
            name: name.clone(),
            example: source
                .rows
                .first()
                .and_then(|row| row.get(index))
                .cloned()
                .unwrap_or_default(),
        })
        .collect();
    serde_json::to_value(ImportInspection {
        sources,
        destinations,
        source_rows: source.rows.len(),
    })
    .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn preview_import_csv(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    csv_data: String,
    date_format: ImportDateFormat,
    mappings: Vec<ImportMapping>,
    row_order: ImportRowOrder,
) -> Result<serde_json::Value, String> {
    let mut client = get_client(&state)?;
    let prepared = prepare_import(
        &mut client,
        &profile_name,
        &table_name,
        &csv_data,
        date_format,
        &mappings,
        row_order,
    )
    .await?;
    let csv = canonical_import_csv(&prepared.columns, &prepared.rows);
    let dates = import_dates(&prepared);
    let shown = preview_positions(prepared.rows.len());
    let preview = ImportPreview {
        columns: prepared.columns,
        rows: shown
            .iter()
            .map(|position| prepared.rows[*position].clone())
            .collect(),
        csv_rows: shown.iter().map(|position| prepared.csv_rows[*position]).collect(),
        source_rows: prepared.rows.len(),
        hidden_rows: prepared.rows.len() - shown.len(),
        rows_before_hidden: IMPORT_PREVIEW_EDGE_ROWS,
        ignored_positions: prepared.ignored_positions,
        empty_columns: prepared.empty_columns,
        missing_required: prepared.missing_required,
        dates,
        csv,
    };
    serde_json::to_value(preview).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn start_import_csv(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    csv_data: String,
    date_format: ImportDateFormat,
    mappings: Vec<ImportMapping>,
    row_order: ImportRowOrder,
) -> Result<ImportProgress, String> {
    let mut client = get_client(&state)?;
    let prepared = prepare_import(
        &mut client,
        &profile_name,
        &table_name,
        &csv_data,
        date_format,
        &mappings,
        row_order,
    )
    .await?;
    let mut prepared = prepared;
    let resolution = resolve_import_currencies(&mut client, &profile_name, &mut prepared).await;
    let converted = match resolution.and_then(|()| convert_import_rows(&prepared)) {
        Ok(converted) => converted,
        Err(validation) => {
            let jobs = state.imports.clone();
            let id = jobs.start(profile_name, prepared.table_name.clone(), prepared.rows.len())?;
            jobs.fail(
                &id,
                validation.problem,
                Some(validation.csv_row),
                validation.failed_data,
            );
            return jobs
                .snapshot(&id)
                .ok_or_else(|| "Import progress tracking is unavailable".to_string());
        }
    };
    let PreparedImport {
        table_name,
        table_revision,
        columns,
        rows,
        csv_rows,
        ..
    } = prepared;
    let jobs = state.imports.clone();
    let id = jobs.start(profile_name.clone(), table_name.clone(), converted.len())?;
    let snapshot = jobs
        .snapshot(&id)
        .ok_or("Could not start import progress tracking")?;
    let running_id = id.clone();
    tauri::async_runtime::spawn(async move {
        run_import_job(
            jobs,
            running_id,
            client,
            profile_name,
            table_name,
            table_revision,
            columns,
            rows,
            csv_rows,
            converted,
        )
        .await;
    });
    Ok(snapshot)
}

#[tauri::command]
pub fn get_import_progress(
    state: State<'_, AppState>,
    id: String,
) -> Result<ImportProgress, String> {
    state
        .imports
        .snapshot(&id)
        .ok_or_else(|| "This import is no longer being tracked.".into())
}

#[tauri::command]
pub fn get_current_import_progress(state: State<'_, AppState>) -> Option<ImportProgress> {
    state.imports.current()
}

#[tauri::command]
pub fn dismiss_import(state: State<'_, AppState>, id: String) {
    state.imports.dismiss(&id);
}

fn require_target(profile_name: &str, table_name: &str, csv_data: &str) -> Result<(), String> {
    if profile_name.trim().is_empty() {
        return Err("Choose a scope.".into());
    }
    if table_name.trim().is_empty() {
        return Err("Choose a target table.".into());
    }
    if csv_data.trim().is_empty() {
        return Err("Choose a CSV file or paste CSV data.".into());
    }
    Ok(())
}

fn read_import_source(csv: &str) -> Result<ImportSource, String> {
    let mut rows = parse_strict_csv(csv)?;
    if rows.len() < 2 {
        return Err("The file needs a header row and at least one data row beneath it.".into());
    }
    let header = rows.remove(0);
    if header.is_empty() {
        return Err("CSV is empty.".into());
    }
    if let Some(row) = rows.iter().find(|row| row.len() != header.len()) {
        return Err(format!(
            "Every row must contain the same number of values as the header. The header has {} and a later row has {}.",
            header.len(),
            row.len()
        ));
    }
    Ok(ImportSource { header, rows })
}

fn parse_strict_csv(input: &str) -> Result<Vec<Vec<String>>, String> {
    let input = input.strip_prefix('\u{feff}').unwrap_or(input);
    if input.is_empty() {
        return Err("CSV is empty.".into());
    }
    let mut chars = input.chars().peekable();
    let mut rows = Vec::new();
    let mut row = Vec::new();
    loop {
        match chars.next() {
            Some('"') => {}
            Some(_) => return Err(strict_csv_error()),
            None if row.is_empty() => break,
            None => return Err(strict_csv_error()),
        }
        let mut field = String::new();
        loop {
            match chars.next() {
                Some('"') if chars.peek() == Some(&'"') => {
                    field.push('"');
                    let _ = chars.next();
                }
                Some('"') => break,
                Some('\n' | '\r') => return Err(strict_csv_error()),
                Some(character) => field.push(character),
                None => return Err("CSV contains an unterminated quoted value.".into()),
            }
        }
        row.push(field);
        match chars.next() {
            Some(',') => continue,
            Some('\n') => rows.push(std::mem::take(&mut row)),
            Some('\r') if chars.next() == Some('\n') => rows.push(std::mem::take(&mut row)),
            Some(_) => return Err(strict_csv_error()),
            None => {
                rows.push(row);
                break;
            }
        }
    }
    if rows.is_empty() {
        Err("CSV is empty.".into())
    } else {
        Ok(rows)
    }
}

fn strict_csv_error() -> String {
    "Invalid CSV. Every field must be enclosed in double quotes, fields separated by commas, and each record kept on one line.".into()
}

fn is_projection_verification(
    field: &ImportFieldDescriptor,
    fields: &[ImportFieldDescriptor],
) -> bool {
    !field.writable
        && fields
            .iter()
            .filter(|candidate| candidate.link.is_some() || candidate.module_reference)
            .any(|link| field.generated_from.starts_with(&format!("{}.", link.name)))
}

fn importable_fields(descriptor: &GetTableImportDescriptorResponse) -> Vec<&ImportFieldDescriptor> {
    descriptor
        .fields
        .iter()
        .filter(|field| field.writable || is_projection_verification(field, &descriptor.fields))
        .collect()
}

fn destination_key(field: &ImportFieldDescriptor) -> String {
    if field.column_id == 0 {
        format!("system:{}", field.name)
    } else {
        format!("id:{}", field.column_id)
    }
}

/// Positions of the rows the preview shows: both ends, so the first and the
/// last row to be imported are always visible.
fn preview_positions(total: usize) -> Vec<usize> {
    if total <= 2 * IMPORT_PREVIEW_EDGE_ROWS {
        return (0..total).collect();
    }
    (0..IMPORT_PREVIEW_EDGE_ROWS)
        .chain(total - IMPORT_PREVIEW_EDGE_ROWS..total)
        .collect()
}

#[derive(Clone, Copy)]
enum SortKind {
    Text,
    Integer,
    Number,
    Date,
    Time,
    DateTime,
}

fn sort_kind(
    field: &ImportFieldDescriptor,
    cell_kind: common::proto::kompress::common::CellKind,
    field_type: &FieldType,
) -> Option<SortKind> {
    use common::proto::kompress::common::CellKind;
    if !field.writable || field.link.is_some() || field.module_reference {
        return None;
    }
    match cell_kind {
        CellKind::Text => Some(SortKind::Text),
        CellKind::Integer => Some(SortKind::Integer),
        CellKind::Decimal | CellKind::Money => Some(SortKind::Number),
        CellKind::Temporal => match field_type {
            FieldType::Date => Some(SortKind::Date),
            FieldType::Time(_) => Some(SortKind::Time),
            FieldType::RawDateTime(_) | FieldType::Instant(_) => Some(SortKind::DateTime),
            _ => None,
        },
        _ => None,
    }
}

fn sorted_positions<K: Ord>(
    values: &[&str],
    parse: impl Fn(&str) -> Result<K, String>,
) -> Result<Vec<usize>, (usize, String)> {
    let mut keys = values.iter().enumerate().map(|(index, raw)| {
        let raw = raw.trim();
        let key = if raw.is_empty() {
            None
        } else {
            Some(parse(raw).map_err(|error| (index, error))?)
        };
        Ok((index, key))
    }).collect::<Result<Vec<_>, (usize, String)>>()?;
    keys.sort_by(|(_, left), (_, right)| match (left, right) {
        (Some(left), Some(right)) => left.cmp(right),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => std::cmp::Ordering::Equal,
    });
    Ok(keys.into_iter().map(|(index, _)| index).collect())
}

fn order_import_rows(
    rows: &mut Vec<Vec<String>>,
    csv_rows: &mut Vec<usize>,
    row_order: &ImportRowOrder,
    sort_column: Option<(usize, &str, SortKind)>,
) -> Result<(), String> {
    match row_order {
        ImportRowOrder::File => {},
        ImportRowOrder::Reversed => {
            rows.reverse();
            csv_rows.reverse();
        },
        ImportRowOrder::Sorted { .. } => {
            let (column_index, name, kind) = sort_column
                .ok_or("The column chosen for the row order is not mapped. Choose another column or map it.")?;
            let values = rows.iter().map(|row| row[column_index].as_str()).collect::<Vec<_>>();
            let positions = match kind {
                SortKind::Text => sorted_positions(&values, |raw| Ok(raw.to_string())),
                SortKind::Integer => sorted_positions(&values, |raw| raw.parse::<i64>().map_err(|error| error.to_string())),
                SortKind::Number => sorted_positions(&values, |raw| common::decimal::parse_decimal_exact(raw).map_err(|error| error.to_string())),
                SortKind::Date => sorted_positions(&values, |raw| raw.parse::<jiff::civil::Date>().map_err(|error| error.to_string())),
                SortKind::Time => sorted_positions(&values, |raw| raw.parse::<jiff::civil::Time>().map_err(|error| error.to_string())),
                SortKind::DateTime => sorted_positions(&values, |raw| raw.parse::<jiff::civil::DateTime>().map_err(|error| error.to_string())),
            }.map_err(|(index, error)| format!(
                "CSV row {}, column {}: '{}' cannot be sorted: {}",
                csv_rows[index], name, values[index], error
            ))?;
            let mut original_rows = std::mem::take(rows);
            let original_csv_rows = std::mem::take(csv_rows);
            for index in positions {
                rows.push(std::mem::take(&mut original_rows[index]));
                csv_rows.push(original_csv_rows[index]);
            }
        },
    }
    Ok(())
}

fn normalize_import_dates(
    fields: &[&ImportFieldDescriptor],
    rows: &mut [Vec<String>],
    date_format: ImportDateFormat,
) -> Result<(), String> {
    for (column_index, field) in fields.iter().enumerate()
        .filter(|(_, field)| FieldType::parse(&field.logical_type) == Ok(FieldType::Date))
    {
        for (row_index, row) in rows.iter_mut().enumerate() {
            let raw = row[column_index].trim();
            if raw.is_empty() {
                continue;
            }
            let date = jiff::civil::Date::strptime(date_format.pattern(), raw).map_err(|_| {
                format!(
                    "CSV row {}, column {}: '{}' is not a valid date for the selected format.",
                    row_index + 2,
                    field.name,
                    raw
                )
            })?;
            row[column_index] = date.to_string();
        }
    }
    Ok(())
}

async fn prepare_import(
    client: &mut crate::grpc::GrpcClient,
    profile_name: &str,
    table_name: &str,
    csv_data: &str,
    date_format: ImportDateFormat,
    mappings: &[ImportMapping],
    row_order: ImportRowOrder,
) -> Result<PreparedImport, String> {
    require_target(profile_name, table_name, csv_data)?;
    let source = read_import_source(csv_data)?;
    let descriptor = client
        .get_table_import_descriptor(profile_name.to_string(), table_name.to_string())
        .await
        .map_err(crate::commands::command_error)?;
    let schema = client.get_table_structure(profile_name.to_string(), table_name.to_string())
        .await.map_err(crate::commands::command_error)?;
    prepare_import_rows(source, descriptor, schema, date_format, mappings, row_order)
}

fn prepare_import_rows(
    source: ImportSource,
    descriptor: GetTableImportDescriptorResponse,
    schema: common::proto::kompress::table_structure::TableStructureResponse,
    date_format: ImportDateFormat,
    mappings: &[ImportMapping],
    row_order: ImportRowOrder,
) -> Result<PreparedImport, String> {
    let table_name = descriptor.table_name.clone();
    let cell_kinds = schema.columns.iter().map(|column| common::proto::kompress::common::CellKind::try_from(column.cell_kind).map(|kind| (column.name.clone(), kind)).map_err(|error| error.to_string())).collect::<Result<HashMap<_, _>, _>>()?;
    let field_types: HashMap<String, String> = schema.columns.iter().map(|column| (column.name.clone(), column.field_type.clone())).collect();
    let money_columns = schema.columns.iter().filter(|column| !column.currency_column.is_empty()).map(|column| (column.name.clone(), column.clone())).collect();
    let currencies = schema.columns.into_iter().map(|column| (column.name, column.currency)).collect();
    let importable = importable_fields(&descriptor);
    if importable.is_empty() {
        return Err(format!(
            "Table '{}' has no columns the import can write or verify.",
            table_name
        ));
    }
    let fields_by_key = importable
        .iter()
        .map(|field| (destination_key(field), *field))
        .collect::<HashMap<_, _>>();
    let mut used_destinations = HashSet::new();
    let mut used_sources = HashSet::new();
    let mut sources_by_key = HashMap::new();
    let mut defaults_by_key = HashMap::new();
    let mut link_matches = Vec::new();
    let mut reference_match = ImportReferenceMatch::Key;
    for mapping in mappings {
        if !used_destinations.insert(mapping.destination_key.as_str()) {
            return Err("A table column is mapped more than once.".into());
        }
        let field = fields_by_key.get(&mapping.destination_key).ok_or_else(|| format!("A mapped column no longer exists in table '{}' or is no longer importable. Prepare the mapping again.", table_name))?;
        if let Some(value) = mapping
            .default_value
            .as_ref()
            .filter(|value| !value.is_empty())
        {
            defaults_by_key.insert(mapping.destination_key.clone(), value.clone());
        }
        if let Some(position) = mapping.source_position {
            if position == 0 || position > source.header.len() {
                return Err(format!(
                    "Column '{}' takes source position {}, but the file has only {} positions. Prepare the mapping again.",
                    field.name,
                    position,
                    source.header.len()
                ));
            }
            if !used_sources.insert(position) {
                return Err(format!(
                    "Source column '{}' at position {} is used for two table columns.",
                    source.header[position - 1],
                    position
                ));
            }
            sources_by_key.insert(mapping.destination_key.clone(), position - 1);
        } else if !defaults_by_key.contains_key(&mapping.destination_key) {
            continue;
        }
        if field.module_reference {
            reference_match = match &mapping.link_match {
                None | Some(LinkMatch::Key) => ImportReferenceMatch::Key,
                Some(LinkMatch::Id) => ImportReferenceMatch::Id,
                Some(LinkMatch::Display) | Some(LinkMatch::Column { .. }) => {
                    return Err(format!(
                        "Account '{}' must be matched by account number or account ID.",
                        field.name
                    ));
                }
            };
            continue;
        }
        if mapping.link_match.as_ref() == Some(&LinkMatch::Key) {
            return Err(format!(
                "Column '{}' is not an account reference.",
                field.name
            ));
        }
        if mapping.link_match.as_ref() == Some(&LinkMatch::Display) {
            let Some(link) = field.link.as_ref() else {
                return Err(format!(
                    "Column '{}' is not a link and cannot be matched by displayed value.",
                    field.name
                ));
            };
            if link.target_row_display_columns.is_empty() {
                return Err(format!(
                    "Link '{}' cannot be matched by displayed value because table '{}' has no row display columns.",
                    field.name, link.target_table_name
                ));
            }
            link_matches.push(ProtoLinkMatch {
                link_column: field.name.clone(),
                by: Some(By::DisplayValue(common::proto::kompress::common::Empty {})),
            });
        }
        if let Some(LinkMatch::Column { column }) = &mapping.link_match {
            if !field.link.as_ref().is_some_and(|link| link.target_match_columns.contains(column)) {
                return Err(format!("Link '{}' cannot be matched by column '{}'.", field.name, column));
            }
            link_matches.push(ProtoLinkMatch {
                link_column: field.name.clone(),
                by: Some(By::TargetColumn(column.clone())),
            });
        }
    }
    if sources_by_key.is_empty() && defaults_by_key.is_empty() {
        return Err("No table column is mapped, so there is nothing to import.".into());
    }

    let selected_fields = importable
        .iter()
        .filter(|field| {
            (field.writable && !field.system && !field.calculated && !field.overridable)
                || sources_by_key.contains_key(&destination_key(field))
                || defaults_by_key.contains_key(&destination_key(field))
        })
        .copied()
        .collect::<Vec<_>>();
    let columns = selected_fields
        .iter()
        .map(|field| field.name.clone())
        .collect::<Vec<_>>();
    let mut rows = source
        .rows
        .iter()
        .map(|row| {
            selected_fields
                .iter()
                .map(|field| {
                    let key = destination_key(field);
                    let value = sources_by_key
                        .get(&key)
                        .and_then(|position| row.get(*position));
                    value
                        .filter(|value| !value.trim().is_empty())
                        .or_else(|| defaults_by_key.get(&key))
                        .or(value)
                        .cloned()
                        .unwrap_or_default()
                })
                .collect::<Vec<_>>()
        })
        .collect::<Vec<_>>();

    normalize_import_dates(&selected_fields, &mut rows, date_format)?;

    let mut csv_rows = (2..rows.len() + 2).collect::<Vec<_>>();
    let sort_column = if let ImportRowOrder::Sorted { destination_key: key } = &row_order {
        let (index, field) = selected_fields.iter().enumerate()
            .find(|(_, field)| destination_key(field) == *key)
            .filter(|_| sources_by_key.contains_key(key) || defaults_by_key.contains_key(key))
            .ok_or("The column chosen for the row order is not mapped. Choose another column or map it.")?;
        let kind = cell_kinds.get(&field.name).and_then(|kind| {
            let field_type = FieldType::parse(field_types.get(&field.name)?).ok()?;
            sort_kind(field, *kind, &field_type)
        }).ok_or_else(|| format!("Column '{}' cannot be used for the row order.", field.name))?;
        Some((index, field.name.as_str(), kind))
    } else {
        None
    };
    order_import_rows(&mut rows, &mut csv_rows, &row_order, sort_column)?;

    let taken = sources_by_key.values().copied().collect::<HashSet<_>>();
    let ignored_positions = (0..source.header.len())
        .filter(|position| !taken.contains(position))
        .map(|position| position + 1)
        .collect();
    let empty_columns = selected_fields
        .iter()
        .filter(|field| {
            !sources_by_key.contains_key(&destination_key(field))
                && !defaults_by_key.contains_key(&destination_key(field))
        })
        .map(|field| field.name.clone())
        .collect::<Vec<_>>();
    let missing_required = selected_fields
        .iter()
        .filter(|field| field.required && !field.may_omit && empty_columns.contains(&field.name))
        .map(|field| field.name.clone())
        .collect();
    let projection_verification_columns = selected_fields
        .iter()
        .filter(|field| is_projection_verification(field, &descriptor.fields))
        .map(|field| field.name.clone())
        .collect();
    let fields = selected_fields
        .into_iter()
        .map(|field| (field.name.clone(), field.clone()))
        .collect();
    Ok(PreparedImport {
        table_name: descriptor.table_name,
        table_revision: descriptor.table_revision,
        columns,
        rows,
        csv_rows,
        ignored_positions,
        empty_columns,
        missing_required,
        fields,
        currencies,
        money_columns,
        row_currencies: Vec::new(),
        cell_kinds,
        field_types,
        link_matches,
        reference_match,
        projection_verification_columns,
    })
}

/// Each day once per column. A posting date is left out, the server refuses one outside the period.
fn import_dates(prepared: &PreparedImport) -> Vec<ImportDate> {
    let mut dates = Vec::new();
    for (index, name) in prepared.columns.iter().enumerate() {
        let Some(field) = prepared.fields.get(name) else {
            continue;
        };
        let posting = FieldType::parse(&field.generated_from) == Ok(FieldType::Accounting(AccountingField::Accounting));
        if posting || prepared.projection_verification_columns.contains(name) {
            continue;
        }
        let field_type = FieldType::parse(&field.logical_type);
        let day = |raw: &str| match &field_type {
            Ok(FieldType::Date) => raw.parse::<jiff::civil::Date>().ok(),
            Ok(FieldType::RawDateTime(_) | FieldType::Instant(_)) => {
                raw.parse::<jiff::civil::DateTime>().ok().map(|value| value.date())
            }
            _ => None,
        };
        let days = prepared
            .rows
            .iter()
            .filter_map(|row| day(row[index].trim()))
            .collect::<BTreeSet<_>>();
        dates.extend(days.into_iter().map(|value| ImportDate { label: name.clone(), value: value.to_string() }));
    }
    dates
}

fn canonical_import_csv(columns: &[String], rows: &[Vec<String>]) -> String {
    fn write_record(output: &mut String, fields: &[String]) {
        for (index, field) in fields.iter().enumerate() {
            if index > 0 {
                output.push(',');
            }
            output.push('"');
            output.push_str(&field.replace('"', "\"\""));
            output.push('"');
        }
        output.push('\n');
    }
    let mut csv = String::new();
    write_record(&mut csv, columns);
    for row in rows {
        write_record(&mut csv, row);
    }
    csv
}

async fn resolve_import_currencies(
    client: &mut crate::grpc::GrpcClient,
    profile: &str,
    prepared: &mut PreparedImport,
) -> Result<(), ImportValidationError> {
    let mut cache = kompress_app::import_export::SourceCurrencyCache::new();
    prepared.row_currencies.clear();
    for (row_index, row) in prepared.rows.iter().enumerate() {
        let value = |name: &str| prepared.columns.iter().position(|column| column == name)
            .and_then(|index| row.get(index)).map(String::as_str).unwrap_or("");
        let mut currencies = HashMap::new();
        for (amount, money) in &prepared.money_columns {
            if money.currency_fill != common::proto::kompress::common::CurrencyFill::LockedToSource as i32
                || value(amount).trim().is_empty() { continue; }
            let source = &money.currency_source_link;
            let field = prepared.fields.get(source);
            let account_number = field.is_some_and(|field| {
                if field.module_reference {
                    prepared.reference_match == ImportReferenceMatch::Key
                } else {
                    field.link.is_none() && prepared.field_types.get(source)
                        .and_then(|kind| FieldType::parse(kind).ok())
                        .is_some_and(|kind| common::account_number::is_account_number_column(&kind, &field.generated_from))
                }
            });
            let matched_by_label = prepared.link_matches.iter().any(|link| &link.link_column == source);
            let currency = kompress_app::import_export::resolve_source_currency(
                client, &mut cache, profile, &prepared.table_name, &money.currency_column,
                amount, source, value(source), account_number, matched_by_label,
            ).await.map_err(|error| ImportValidationError {
                csv_row: prepared.csv_rows[row_index],
                problem: ImportProblem {
                    column: Some(source.clone()),
                    received: Some(value(source).to_string()),
                    ..ImportProblem::new(error.to_string())
                },
                failed_data: import_row_data(&prepared.columns, row),
            })?;
            currencies.insert(amount.clone(), currency);
        }
        prepared.row_currencies.push(currencies);
    }
    Ok(())
}

fn convert_import_rows(
    prepared: &PreparedImport,
) -> Result<Vec<TableDataImportRow>, ImportValidationError> {
    prepared
        .rows
        .iter()
        .enumerate()
        .map(|(row_index, row)| {
            let data = prepared
                .columns
                .iter()
                .enumerate()
                .map(|(column_index, column)| {
                    let field = prepared.fields.get(column).ok_or_else(|| {
                        (
                            row_index,
                            column.clone(),
                            "Missing column type".to_string(),
                        )
                    })?;
                    let raw = row
                        .get(column_index)
                        .map(String::as_str)
                        .unwrap_or_default();
                    let raw = if field.module_reference || prepared.projection_verification_columns.contains(column) {
                        raw
                    } else {
                        raw.trim()
                    };
                    let field_type = prepared.field_types.get(column)
                        .ok_or_else(|| (row_index, column.clone(), "Missing column field type".to_string()))?;
                    let field_type = FieldType::parse(field_type)
                        .map_err(|error| (row_index, column.clone(), error.to_string()))?;
                    // A reference names its account by number or by id; the
                    // column that defines the account always holds its number.
                    let account_number = if field.module_reference {
                        prepared.reference_match == ImportReferenceMatch::Key
                    } else {
                        field.link.is_none()
                            && common::account_number::is_account_number_column(&field_type, &field.generated_from)
                    };
                    let normalized_account;
                    let raw = if account_number && !raw.is_empty() {
                        normalized_account = super::accounting::normalize_account_number(raw.to_owned())
                            .map_err(|error| (row_index, column.clone(), error))?;
                        normalized_account.as_str()
                    } else { raw };
                    let column_kind = *prepared.cell_kinds.get(column)
                        .ok_or_else(|| (row_index, column.clone(), "Missing column cell kind".to_string()))?;
                    if column_kind == common::proto::kompress::common::CellKind::Unspecified {
                        return Err((row_index, column.clone(), "Column cell kind is unspecified".to_string()));
                    }
                    // An account id stays the file's text: accounting resolves
                    // it, whether it stores the account as a link or a number.
                    if field.module_reference
                        && prepared.reference_match == ImportReferenceMatch::Id
                        && !raw.parse::<i64>().ok().is_some_and(|id| id > 0)
                    {
                        return Err((
                            row_index,
                            column.clone(),
                            "Column must contain a positive account ID.".to_string(),
                        ));
                    }
                    let links = if prepared.link_matches.iter().any(|link_match| &link_match.link_column == column) {
                        common::cell_input::ImportedLinks::Labels
                    } else {
                        common::cell_input::ImportedLinks::Ids
                    };
                    let value = common::cell_input::convert_import_value(
                        raw,
                        column_kind,
                        &field_type,
                        if let Some(money) = prepared.money_columns.get(column) {
                            if money.currency_fill == common::proto::kompress::common::CurrencyFill::LockedToSource as i32 {
                                prepared.row_currencies.get(row_index).and_then(|currencies| currencies.get(column)).map(String::as_str).unwrap_or("")
                            } else {
                                prepared.columns.iter().position(|name| name == &money.currency_column)
                                    .and_then(|index| row.get(index)).map(|value| value.trim()).unwrap_or("")
                            }
                        } else { prepared.currencies.get(column).map(String::as_str).unwrap_or("") },
                        links,
                    )
                    .map_err(|error| (row_index, column.clone(), error.to_string()))?;
                    if !prepared.projection_verification_columns.contains(column)
                        && common::cell_input::cell_kind_of(&value)
                            .is_some_and(|kind| !field.accepted_kinds.contains(&(kind as i32)))
                    {
                        return Err((row_index, column.clone(), "Column does not accept this cell kind".to_string()));
                    }
                    Ok((column.clone(), common::cell_input::import_value_write(value, field.overridable)))
                })
                .collect::<Result<HashMap<_, _>, _>>()?;
            Ok(TableDataImportRow {
                data,
                link_matches: prepared.link_matches.clone(),
                reference_match: prepared.reference_match as i32,
            })
        })
        .collect::<Result<Vec<_>, _>>()
        .map_err(|(row_index, column, error)| ImportValidationError {
            csv_row: prepared.csv_rows[row_index],
            problem: ImportProblem {
                received: prepared.columns.iter().position(|name| name == &column)
                    .map(|index| prepared.rows[row_index].get(index).cloned().unwrap_or_default()),
                column: Some(column),
                ..ImportProblem::new(error)
            },
            failed_data: import_row_data(&prepared.columns, &prepared.rows[row_index]),
        })
}

async fn run_import_job(
    jobs: ImportJobs,
    job_id: String,
    mut client: crate::grpc::GrpcClient,
    profile_name: String,
    table_name: String,
    table_revision: i64,
    columns: Vec<String>,
    source_rows: Vec<Vec<String>>,
    csv_rows: Vec<usize>,
    rows: Vec<TableDataImportRow>,
) {
    let import_id = match client.begin_table_data_import(profile_name).await {
        Ok(response) => response.import_id,
        Err(error) => return jobs.fail(&job_id, import_error_problem(&error), None, Vec::new()),
    };
    let mut staged = 0usize;
    for chunk in rows.chunks(IMPORT_CHUNK_SIZE) {
        let request = common::proto::kompress::tables_data::StageTableDataImportRequest {
            import_id: import_id.clone(),
            table_name: table_name.clone(),
            rows: chunk.to_vec(),
            expected_table_revision: table_revision,
        };
        match client.stage_table_data_import(request).await {
            Ok(response) => {
                staged =
                    usize::try_from(response.total_staged_rows).unwrap_or(staged + chunk.len());
                jobs.advance(&job_id, staged);
            }
            Err(error) => {
                let failed_index = failed_row_index(&error).map(|index| staged + index);
                let csv_row = failed_index.and_then(|index| csv_rows.get(index).copied());
                let failed_data = failed_index
                    .and_then(|index| source_rows.get(index))
                    .map(|row| import_row_data(&columns, row))
                    .unwrap_or_default();
                let _ = client.abort_table_data_import(import_id.clone()).await;
                return jobs.fail(&job_id, import_error_problem(&error), csv_row, failed_data);
            }
        }
    }
    let result = client.commit_table_data_import(import_id.clone()).await;
    match result {
        Ok(response) if response.success => jobs.succeed(
            &job_id,
            usize::try_from(response.inserted_rows).unwrap_or(staged),
        ),
        Ok(_) => jobs.fail(
            &job_id,
            ImportProblem::new("Import did not complete; no rows were saved".into()),
            None,
            Vec::new(),
        ),
        Err(error) => {
            let _ = client.abort_table_data_import(import_id).await;
            let failed_index = failed_row_index(&error);
            let csv_row = failed_index.and_then(|index| csv_rows.get(index).copied());
            let failed_data = failed_index
                .and_then(|index| source_rows.get(index))
                .map(|row| import_row_data(&columns, row))
                .unwrap_or_default();
            jobs.fail(&job_id, import_error_problem(&error), csv_row, failed_data);
        }
    }
}

fn import_row_data(columns: &[String], row: &[String]) -> Vec<FailedImportValue> {
    columns
        .iter()
        .enumerate()
        .map(|(index, column)| FailedImportValue {
            column: column.clone(),
            value: row.get(index).cloned().unwrap_or_default(),
        })
        .collect()
}

fn import_error_problem(error: &anyhow::Error) -> ImportProblem {
    if let Some(status) = error.chain().find_map(|cause| cause.downcast_ref::<tonic::Status>()) {
        if let Some(problem) = common::grpc_error::import_row_problem(status) {
            let calculated_check = super::is_calculated_check(status).then(|| super::grpc_error(status));
            let empty_inputs = calculated_check.as_ref()
                .and_then(|check| check["args"]["inputs"].as_str())
                .and_then(|inputs| serde_json::from_str(inputs).ok())
                .unwrap_or_default();
            return ImportProblem {
                title: problem.title,
                calculated_check,
                empty_inputs,
                column: (!problem.column.is_empty()).then_some(problem.column),
                received: problem.received,
                database: (!problem.database.is_empty()).then_some(problem.database),
                help: (!problem.help.is_empty()).then_some(problem.help),
                database_row: problem.database_row.map(Into::into),
                database_source: (!problem.database_source.is_empty()).then_some(problem.database_source),
                script: problem.script,
                script_inputs: problem.script_inputs.into_iter().map(|input| ImportScriptInput {
                    table: input.table_name, column: input.column, value: input.value,
                    row: input.row.map(Into::into), aggregate: input.aggregate, aggregated_rows: input.aggregated_rows,
                }).collect(),
            };
        }
        return ImportProblem::new(status.message().to_string());
    }
    ImportProblem::new(format!("{error:#}"))
}

fn failed_row_index(error: &anyhow::Error) -> Option<usize> {
    error
        .chain()
        .find_map(|cause| cause.downcast_ref::<tonic::Status>())?
        .metadata()
        .get(common::grpc_error::IMPORT_FAILED_ROW_INDEX_METADATA_KEY)?
        .to_str()
        .ok()?
        .parse()
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculated_check_uses_the_same_translation_on_save_and_import() {
        let message = "Doplňte poznámku.\nNot filled in: Comment.";
        let mut status = tonic::Status::invalid_argument(message);
        assert_eq!(super::super::grpc_error(&status)["kind"], "grpc");
        status.metadata_mut().insert(common::grpc_error::ERROR_REASON_METADATA_KEY, "calculated-check".parse().unwrap());
        status.metadata_mut().insert("kompress-message-key", "server-calculated-check".parse().unwrap());
        status.metadata_mut().insert_bin("kompress-message-args-bin",
            tonic::metadata::MetadataValue::from_bytes(r#"{"detail1":"","text":"Doplňte poznámku.","detail2":"\nNot filled in: Comment.","inputs":"[\"Comment\"]"}"#.as_bytes()));
        let status = common::grpc_error::with_import_row_problem(status,
            &common::proto::kompress::tables_data::ImportRowProblem {
                title: message.into(), column: "Review".into(), received: Some("bad".into()),
                database: "Review allows: ok".into(), ..Default::default()
            });
        let saved: serde_json::Value = serde_json::from_str(&super::super::command_error(status.clone())).unwrap();
        assert_eq!(saved["kind"], "calculated-check");
        assert_eq!(saved["args"]["detail1"], "");
        assert_eq!(saved["args"]["text"], "Doplňte poznámku.");
        assert_eq!(saved["args"]["detail2"], "\nNot filled in: Comment.");
        let problem = import_error_problem(&anyhow::Error::new(status));
        assert_eq!(problem.title, message);
        assert_eq!(problem.calculated_check, Some(saved));
        assert_eq!(problem.empty_inputs, ["Comment"]);
        assert_eq!(problem.column.as_deref(), Some("Review"));
        assert_eq!(problem.received.as_deref(), Some("bad"));
        assert_eq!(problem.database.as_deref(), Some("Review allows: ok"));
    }

    #[test]
    fn inherited_required_input_is_reported_when_unmapped() {
        let required_field = ImportFieldDescriptor {
            column_id: 1, name: "Amount".into(), logical_type: "text".into(),
            writable: true, required: true, required_by: vec!["Total".into()],
            may_omit: false, ..Default::default()
        };
        let optional_field = ImportFieldDescriptor {
            column_id: 2, name: "Note".into(), logical_type: "text".into(),
            writable: true, required: false, may_omit: true, ..Default::default()
        };
        let mappings = vec![ImportMapping {
            destination_key: destination_key(&optional_field),
            source_position: Some(1),
            default_value: None,
            link_match: None,
        }];
        let prepared = prepare_import_rows(
            ImportSource { header: vec!["Note".into()], rows: vec![vec!["value".into()]] },
            GetTableImportDescriptorResponse { table_name: "items".into(), fields: vec![required_field, optional_field], ..Default::default() },
            Default::default(), ImportDateFormat::YyyyMmDd, &mappings, ImportRowOrder::File,
        ).unwrap();
        assert_eq!(prepared.missing_required, vec!["Amount"]);
    }

    #[test]
    fn import_preview_names_each_day_once_for_every_date_column() {
        let field = |id, name: &str, logical_type: &str, generated_from: &str| ImportFieldDescriptor {
            column_id: id, name: name.into(), logical_type: logical_type.into(), generated_from: generated_from.into(),
            writable: true, ..Default::default()
        };
        let fields = vec![
            field(1, "Due", "date", ""), field(2, "Seen", "instant(3)", ""), field(3, "Loaded", "raw_datetime", ""),
            field(4, "Posted", "date", "accounting"), field(5, "Note", "text", ""),
        ];
        let mappings = fields.iter().enumerate().map(|(index, field)| ImportMapping {
            destination_key: destination_key(field), source_position: Some(index + 1), default_value: None, link_match: None,
        }).collect::<Vec<_>>();
        let row = |values: [&str; 5]| values.map(String::from).to_vec();
        let prepared = prepare_import_rows(
            ImportSource {
                header: row(["Due", "Seen", "Loaded", "Posted", "Note"]),
                rows: vec![
                    row(["03-01-2027", "2027-01-01T00:30:00", "", "05-01-2027", "2027-01-09"]),
                    row(["31-12-2026", "2027-01-01T18:00:00", "2026-05-01T08:00:00", "05-01-2027", ""]),
                    row(["03-01-2027", "", "", "05-01-2027", ""]),
                ],
            },
            GetTableImportDescriptorResponse { table_name: "items".into(), fields, ..Default::default() },
            Default::default(), ImportDateFormat::DdMmYyyy, &mappings, ImportRowOrder::File,
        ).unwrap();
        let dates = import_dates(&prepared).into_iter().map(|date| (date.label, date.value)).collect::<Vec<_>>();
        assert_eq!(dates, [
            ("Due", "2026-12-31"), ("Due", "2027-01-03"), ("Seen", "2027-01-01"), ("Loaded", "2026-05-01"),
        ].map(|(label, value)| (label.to_string(), value.to_string())));
    }

    #[test]
    fn prepare_import_rows_omits_only_unmapped_calculated_fields() {
        let field = |id, name: &str, calculated| ImportFieldDescriptor {
            column_id: id, name: name.into(), logical_type: "text".into(),
            writable: true, calculated, required: calculated, may_omit: calculated,
            ..Default::default()
        };
        let fields = vec![field(1, "input", false), field(2, "total", true), field(3, "note", false)];
        for mapped in [false, true] {
            let mut mappings = vec![ImportMapping {
                destination_key: destination_key(&fields[0]), source_position: Some(1),
                default_value: None, link_match: None,
            }];
            if mapped {
                mappings.push(ImportMapping {
                    destination_key: destination_key(&fields[1]), source_position: Some(2),
                    default_value: None, link_match: None,
                });
            }
            let prepared = prepare_import_rows(
                ImportSource { header: vec!["input".into(), "total".into()], rows: vec![vec!["value".into(), "".into()]] },
                GetTableImportDescriptorResponse { table_name: "items".into(), fields: fields.clone(), ..Default::default() },
                Default::default(), ImportDateFormat::YyyyMmDd, &mappings, ImportRowOrder::File,
            ).unwrap();
            assert_eq!(prepared.columns, if mapped { vec!["input", "total", "note"] } else { vec!["input", "note"] });
            assert_eq!(prepared.rows, if mapped { vec![vec!["value", "", ""]] } else { vec![vec!["value", ""]] });
            assert_eq!(prepared.empty_columns, vec!["note"]);
            assert!(prepared.missing_required.is_empty());
        }
    }

    #[test]
    fn completed_import_duration_stops_at_completion() {
        let finished = Instant::now() - Duration::from_secs(30);
        let job = ImportJob {
            profile_name: "y2026".into(),
            table_name: "items".into(),
            total_rows: 10,
            staged_rows: 10,
            inserted_rows: 10,
            started: finished - Duration::from_secs(5),
            finished: Some(finished),
            outcome: Some(ImportOutcome::Succeeded),
        };
        let progress = progress_snapshot("completed", &job);
        assert_eq!(progress.status, "succeeded");
        assert_eq!(progress.profile_name, "y2026");
        assert_eq!(progress.elapsed_seconds, 5);
        assert_eq!(progress.rows_per_second, Some(2));
    }

    #[test]
    fn latest_import_result_remains_available_until_the_next_import() {
        let jobs = ImportJobs::default();
        let id = jobs.start("y2026".into(), "items".into(), 3).unwrap();
        jobs.succeed(&id, 3);
        jobs.inner.lock().unwrap().get_mut(&id).unwrap().finished =
            Some(Instant::now() - FINISHED_JOB_RETENTION - Duration::from_secs(1));
        let current = jobs.current().unwrap();
        assert_eq!(current.id, id);
        assert_eq!(current.status, "succeeded");
        assert_eq!(current.inserted_rows, 3);
        let next = jobs.start("y2026".into(), "other".into(), 1).unwrap();
        assert_eq!(jobs.current().unwrap().id, next);
        assert!(jobs.snapshot(&id).is_none());
    }

    #[test]
    fn a_shown_import_result_is_forgotten() {
        let jobs = ImportJobs::default();
        let running = jobs.start("y2026".into(), "items".into(), 3).unwrap();
        jobs.dismiss(&running);
        assert_eq!(jobs.current().unwrap().id, running);
        jobs.succeed(&running, 3);
        jobs.dismiss(&running);
        assert!(jobs.current().is_none());
    }

    fn link_import(value: &str, display: bool) -> PreparedImport {
        let name = "category".to_string();
        PreparedImport {
            table_name: "products".to_string(),
            table_revision: 1,
            cell_kinds: HashMap::from([(name.clone(), common::proto::kompress::common::CellKind::Link)]),
            currencies: HashMap::new(),
            money_columns: HashMap::new(),
            row_currencies: Vec::new(),
            field_types: HashMap::from([(name.clone(), "link(categories)".to_string())]),
            columns: vec![name.clone()],
            rows: vec![vec![value.to_string()]],
            csv_rows: vec![2],
            ignored_positions: Vec::new(),
            empty_columns: Vec::new(),
            missing_required: Vec::new(),
            fields: HashMap::from([(
                name.clone(),
                ImportFieldDescriptor {
                    name: name.clone(),
                    storage_type: "BIGINT".to_string(),
                    logical_type: "link(categories)".to_string(),
                    accepted_kinds: vec![common::proto::kompress::common::CellKind::Link as i32, common::proto::kompress::common::CellKind::Text as i32],
                    link: Some(Default::default()),
                    ..Default::default()
                },
            )]),
            link_matches: display.then_some(ProtoLinkMatch {
                link_column: name,
                by: Some(By::DisplayValue(common::proto::kompress::common::Empty {})),
            }).into_iter().collect(),
            reference_match: ImportReferenceMatch::Key,
            projection_verification_columns: HashSet::new(),
        }
    }

    #[test]
    fn mapped_money_uses_the_currency_in_the_same_row() {
        let mut prepared = link_import("10.50", false);
        prepared.columns = vec!["amount".into(), "currency".into()];
        prepared.rows = vec![vec!["10.50".into(), "EUR".into()], vec!["20".into(), "CZK".into()]];
        prepared.csv_rows = vec![2, 3];
        prepared.link_matches.clear();
        prepared.fields = ["amount", "currency"].into_iter().map(|name| (name.into(), ImportFieldDescriptor {
            name: name.into(), accepted_kinds: vec![common::proto::kompress::common::CellKind::Money as i32, common::proto::kompress::common::CellKind::Text as i32],
            ..Default::default()
        })).collect();
        prepared.field_types = HashMap::from([("amount".into(), "money".into()), ("currency".into(), "currency".into())]);
        prepared.cell_kinds = HashMap::from([("amount".into(), common::proto::kompress::common::CellKind::Money), ("currency".into(), common::proto::kompress::common::CellKind::Text)]);
        prepared.money_columns.insert("amount".into(), common::proto::kompress::table_structure::TableColumn {
            currency_column: "currency".into(), ..Default::default()
        });
        let rows = convert_import_rows(&prepared).unwrap_or_else(|error| panic!("{}", error.problem.title));
        for (row, currency) in rows.iter().zip(["EUR", "CZK"]) {
            let Some(common::proto::kompress::common::cell_value::Kind::Money(money)) = &row.data["amount"].plain_value().unwrap().kind else { panic!("money expected") };
            assert_eq!(money.currency, currency);
        }
        prepared.money_columns.get_mut("amount").unwrap().currency_fill = common::proto::kompress::common::CurrencyFill::LockedToSource as i32;
        prepared.row_currencies = vec![HashMap::from([("amount".into(), "JPY".into())]); 2];
        let rows = convert_import_rows(&prepared).unwrap_or_else(|error| panic!("{}", error.problem.title));
        let Some(common::proto::kompress::common::cell_value::Kind::Money(money)) = &rows[0].data["amount"].plain_value().unwrap().kind else { panic!("money expected") };
        assert_eq!(money.currency, "JPY");
    }

    #[test]
    fn imported_dates_use_selected_format_before_typed_conversion() {
        use common::proto::kompress::common::{CellKind, cell_value::Kind};
        for (writable, storage_type) in [(true, "DATE"), (true, "TEXT"), (false, "DATE")] {
            let mut prepared = link_import("09-01-17", false);
            let field = prepared.fields.get_mut("category").unwrap();
            field.logical_type = "date".into();
            field.storage_type = storage_type.into();
            field.writable = writable;
            field.link = None;
            field.accepted_kinds = vec![CellKind::Temporal as i32];
            prepared.field_types.insert("category".into(), "date".into());
            prepared.cell_kinds.insert("category".into(), CellKind::Temporal);
            if !writable {
                prepared.projection_verification_columns.insert("category".into());
            }
            let fields = prepared.columns.iter().map(|column| &prepared.fields[column]).collect::<Vec<_>>();
            normalize_import_dates(&fields, &mut prepared.rows, ImportDateFormat::DdMmYy).unwrap();

            let rows = convert_import_rows(&prepared).unwrap_or_else(|error| panic!("{}", error.problem.title));
            assert_eq!(prepared.rows[0][0], "2017-01-09");
            assert_eq!(rows[0].data["category"].plain_value().unwrap().kind, Some(Kind::Temporal("2017-01-09".into())));
        }
    }

    #[test]
    fn import_date_normalization_preserves_text_and_reports_invalid_dates() {
        let date = ImportFieldDescriptor { name: "Datum".into(), logical_type: "date".into(), ..Default::default() };
        let text = ImportFieldDescriptor { name: "Note".into(), logical_type: "text".into(), storage_type: "DATE".into(), ..Default::default() };
        let mut rows = vec![vec!["".into(), "09-01-17".into()], vec!["31-02-17".into(), "keep".into()]];

        let error = normalize_import_dates(&[&date, &text], &mut rows, ImportDateFormat::DdMmYy).unwrap_err();
        assert_eq!(rows[0], ["", "09-01-17"]);
        assert!(error.contains("CSV row 3, column Datum: '31-02-17'"));
    }

    #[test]
    fn preview_shows_both_ends_of_a_long_import() {
        assert_eq!(preview_positions(20), (0..20).collect::<Vec<_>>());
        assert_eq!(
            preview_positions(25),
            (0..10).chain(15..25).collect::<Vec<_>>()
        );
    }

    #[test]
    fn reversed_rows_keep_original_csv_rows() {
        let mut rows = vec![vec!["first".into()], vec!["last".into()]];
        let mut csv_rows = vec![2, 3];

        order_import_rows(&mut rows, &mut csv_rows, &ImportRowOrder::Reversed, None).unwrap();

        assert_eq!(rows, vec![vec!["last"], vec!["first"]]);
        assert_eq!(csv_rows, vec![3, 2]);
    }

    #[test]
    fn date_order_is_stable_and_keeps_empty_values_last() {
        let mut rows = vec![
            vec!["2025-02-01".into()],
            vec!["2024-01-01".into()],
            vec!["2024-01-01".into()],
            vec!["   ".into()],
        ];
        let mut csv_rows = vec![2, 3, 4, 5];
        let order = ImportRowOrder::Sorted { destination_key: "id:12".into() };

        order_import_rows(&mut rows, &mut csv_rows, &order, Some((0, "date", SortKind::Date))).unwrap();

        assert_eq!(csv_rows, vec![3, 4, 2, 5]);
        assert_eq!(rows, vec![vec!["2024-01-01"], vec!["2024-01-01"], vec!["2025-02-01"], vec!["   "]]);
    }

    #[test]
    fn number_order_uses_numeric_values() {
        let mut rows = vec![vec!["10".into()], vec!["9".into()]];
        let mut csv_rows = vec![2, 3];
        let order = ImportRowOrder::Sorted { destination_key: "id:12".into() };

        order_import_rows(&mut rows, &mut csv_rows, &order, Some((0, "amount", SortKind::Number))).unwrap();

        assert_eq!(rows, vec![vec!["9"], vec!["10"]]);
        assert_eq!(csv_rows, vec![3, 2]);
    }

    #[test]
    fn invalid_sort_value_reports_original_csv_row() {
        let mut rows = vec![vec!["9".into()], vec!["invalid".into()]];
        let mut csv_rows = vec![2, 3];
        let order = ImportRowOrder::Sorted { destination_key: "id:12".into() };

        let error = order_import_rows(&mut rows, &mut csv_rows, &order, Some((0, "amount", SortKind::Number))).unwrap_err();

        assert!(error.starts_with("CSV row 3, column amount: 'invalid' cannot be sorted:"));
    }

    #[test]
    fn reversed_validation_error_keeps_original_csv_row_and_data() {
        let mut prepared = link_import("100", false);
        prepared.rows.push(vec!["not-an-id".into()]);
        prepared.csv_rows.push(3);
        order_import_rows(&mut prepared.rows, &mut prepared.csv_rows, &ImportRowOrder::Reversed, None).unwrap();

        let error = convert_import_rows(&prepared).err().expect("invalid link must fail");

        assert_eq!(error.csv_row, 3);
        assert_eq!(error.failed_data.len(), 1);
        assert_eq!(error.failed_data[0].column, "category");
        assert_eq!(error.failed_data[0].value, "not-an-id");
    }

    #[test]
    fn mapped_overridable_links_request_manual_values_or_automatic_blanks() {
        use common::proto::kompress::common::cell_write::Operation;
        for display in [false, true] {
            let mut prepared = link_import("42", display);
            prepared.fields.get_mut("category").unwrap().overridable = true;
            let rows = convert_import_rows(&prepared).unwrap();
            assert!(matches!(&rows[0].data["category"].operation, Some(Operation::Manual(_))));
            prepared.rows[0][0].clear();
            let rows = convert_import_rows(&prepared).unwrap();
            assert!(matches!(&rows[0].data["category"].operation, Some(Operation::Automatic(_))));
        }
    }

    #[test]
    fn optional_blank_links_are_sent_as_null_in_both_matching_modes() {
        for display in [false, true] {
            for blank in ["", "   "] {
                let rows = convert_import_rows(&link_import(blank, display))
                    .unwrap_or_else(|error| panic!("{}", error.problem.title));
                assert_eq!(
                    rows[0].data["category"].plain_value().unwrap(),
                    &kompress_app::value::convert_input_value("", common::proto::kompress::common::CellKind::Integer, &FieldType::BigInt, "", "category").unwrap()
                );
            }
        }
    }

    #[test]
    fn numeric_display_link_is_marked_for_server_resolution() {
        let rows = convert_import_rows(&link_import("100", true)).unwrap();

        assert_eq!(rows[0].link_matches, [ProtoLinkMatch {
            link_column: "category".into(),
            by: Some(By::DisplayValue(common::proto::kompress::common::Empty {})),
        }]);
        assert_eq!(format!("{:?}", rows[0].data["category"].plain_value().unwrap().kind), "Some(Text(\"100\"))");
        let rows = convert_import_rows(&link_import("100", false)).unwrap();
        assert!(rows[0].link_matches.is_empty());
        assert_eq!(
            format!("{:?}", rows[0].data["category"].plain_value().unwrap().kind),
            "Some(Link(LinkValue { id: 100, version: None }))"
        );
    }

    #[test]
    fn target_column_link_is_sent_as_text_for_server_resolution() {
        let mut prepared = link_import("100", false);
        prepared.link_matches.push(ProtoLinkMatch {
            link_column: "category".into(),
            by: Some(By::TargetColumn("name".into())),
        });

        let rows = convert_import_rows(&prepared).unwrap();

        assert_eq!(format!("{:?}", rows[0].data["category"].plain_value().unwrap().kind), "Some(Text(\"100\"))");
        assert_eq!(rows[0].link_matches, [ProtoLinkMatch {
            link_column: "category".into(),
            by: Some(By::TargetColumn("name".into())),
        }]);
    }

    #[test]
    fn account_numbers_are_sent_without_link_resolution() {
        for (input, account) in [("013001", "013001"), ("013/001", "013001"), ("1015", "1015")] {
            let mut prepared = link_import(input, false);
            let field = prepared.fields.get_mut("category").unwrap();
            field.storage_type = "TEXT".to_string();
            field.logical_type = "account".to_string();
            field.link = None;
            field.module_reference = true;
            prepared.field_types.insert("category".into(), "account".into());
            prepared.cell_kinds.insert("category".into(), common::proto::kompress::common::CellKind::Text);

            let rows =
                convert_import_rows(&prepared).unwrap_or_else(|error| panic!("{}", error.problem.title));

            assert!(rows[0].link_matches.is_empty());
            assert_eq!(rows[0].reference_match, ImportReferenceMatch::Key as i32);
            assert_eq!(
                rows[0].data["category"].plain_value().unwrap(),
                &kompress_app::value::convert_input_value(account, common::proto::kompress::common::CellKind::Text, &FieldType::Text, "", "category").unwrap()
            );
        }
    }

    #[test]
    fn the_column_defining_an_account_is_sent_as_digits() {
        let mut prepared = link_import("311/40/2", false);
        let field = prepared.fields.get_mut("category").unwrap();
        field.storage_type = "TEXT".to_string();
        field.logical_type = "account".to_string();
        field.link = None;
        prepared.field_types.insert("category".into(), "account".into());
        prepared.cell_kinds.insert("category".into(), common::proto::kompress::common::CellKind::Text);

        let rows =
            convert_import_rows(&prepared).unwrap_or_else(|error| panic!("{}", error.problem.title));

        assert_eq!(
            rows[0].data["category"].plain_value().unwrap(),
            &kompress_app::value::convert_input_value("311402", common::proto::kompress::common::CellKind::Text, &FieldType::Text, "", "category").unwrap()
        );
    }

    #[test]
    fn account_id_mode_preserves_the_id_and_reaches_the_server() {
        let mut prepared = link_import("9007199254740993", false);
        let field = prepared.fields.get_mut("category").unwrap();
        field.storage_type = "TEXT".into();
        field.logical_type = "account".into();
        field.link = None;
        field.module_reference = true;
        field.accepted_kinds = vec![common::proto::kompress::common::CellKind::Text as i32];
        prepared.field_types.insert("category".into(), "account".into());
        prepared.cell_kinds.insert("category".into(), common::proto::kompress::common::CellKind::Text);
        prepared.reference_match = ImportReferenceMatch::Id;

        // Accounting reads the id from the text, for a linked account too.
        let rows =
            convert_import_rows(&prepared).unwrap_or_else(|error| panic!("{}", error.problem.title));
        assert_eq!(rows[0].reference_match, ImportReferenceMatch::Id as i32);
        assert!(rows[0].link_matches.is_empty());
        assert_eq!(
            format!("{:?}", rows[0].data["category"].plain_value().unwrap().kind),
            "Some(Text(\"9007199254740993\"))"
        );

        for invalid in ["221/20/1", "0", "-1", "1.5", "9223372036854775808"] {
            prepared.rows[0][0] = invalid.into();
            let error = convert_import_rows(&prepared)
                .err()
                .expect("invalid account ID must fail");
            assert_eq!(error.csv_row, 2);
            assert!(error.problem.title.contains("positive account ID"));
        }
    }

    #[test]
    fn row_id_mode_requires_an_integer() {
        let error = convert_import_rows(&link_import("not-an-id", false)).unwrap_err();

        assert_eq!(error.problem.column.as_deref(), Some("category"));
        assert_eq!(error.problem.received.as_deref(), Some("not-an-id"));
        assert!(!error.problem.title.is_empty());
    }

    #[test]
    fn projection_verification_keeps_exact_csv_text() {
        let name = "customer_name".to_string();
        let mut prepared = link_import("  Exact value  ", false);
        prepared.columns = vec![name.clone()];
        prepared.rows = vec![vec!["  Exact value  ".to_string()]];
        prepared.fields = HashMap::from([(
            name.clone(),
            ImportFieldDescriptor {
                name: name.clone(),
                storage_type: "TEXT".to_string(),
                logical_type: "text".to_string(),
                ..Default::default()
            },
        )]);
        prepared.field_types = HashMap::from([(name.clone(), "text".to_string())]);
        prepared.cell_kinds = HashMap::from([(name.clone(), common::proto::kompress::common::CellKind::Text)]);
        prepared.projection_verification_columns = HashSet::from([name.clone()]);

        let rows = convert_import_rows(&prepared).unwrap();

        assert_eq!(
            format!("{:?}", rows[0].data[&name].plain_value().unwrap().kind),
            "Some(Text(\"  Exact value  \"))"
        );
    }

    #[test]
    fn linked_value_is_available_as_a_verification_field() {
        let fields = vec![
            ImportFieldDescriptor {
                name: "customer".to_string(),
                writable: true,
                link: Some(Default::default()),
                ..Default::default()
            },
            ImportFieldDescriptor {
                name: "customer_name".to_string(),
                generated: false,
                generated_from: "customer.name".to_string(),
                ..Default::default()
            },
        ];

        assert!(is_projection_verification(&fields[1], &fields));
    }
}
