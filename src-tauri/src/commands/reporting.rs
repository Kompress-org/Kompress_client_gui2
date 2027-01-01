use crate::state::AppState;
use crate::wire::Wire;
use common::proto::kompress::analytics::*;
use tauri::State;

fn client(state: &AppState) -> Result<crate::grpc::GrpcClient, String> {
    let guard = state
        .grpc
        .lock()
        .map_err(|_| "Connection state is unavailable".to_owned())?;
    guard
        .as_ref()
        .cloned()
        .ok_or_else(|| "not connected".to_owned())
}

#[tauri::command]
pub async fn list_report_assets(
    state: State<'_, AppState>,
    request: Wire<ListReportAssetsRequest>,
) -> Result<Wire<ListReportAssetsResponse>, String> {
    client(&state)?
        .list_report_assets(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_report_asset(
    state: State<'_, AppState>,
    request: Wire<GetReportAssetRequest>,
) -> Result<Wire<ReportAsset>, String> {
    client(&state)?
        .get_report_asset(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn save_report_draft(
    state: State<'_, AppState>,
    request: Wire<SaveReportDraftRequest>,
) -> Result<Wire<ReportAsset>, String> {
    client(&state)?
        .save_report_draft(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn validate_report(
    state: State<'_, AppState>,
    request: Wire<ValidateReportRequest>,
) -> Result<Wire<ReportAsset>, String> {
    client(&state)?
        .validate_report(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn publish_report(
    state: State<'_, AppState>,
    request: Wire<PublishReportRequest>,
) -> Result<Wire<ReportAsset>, String> {
    client(&state)?
        .publish_report(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_report_versions(
    state: State<'_, AppState>,
    request: Wire<ReportAssetRef>,
) -> Result<Wire<ListReportVersionsResponse>, String> {
    client(&state)?
        .list_report_versions(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn restore_report_draft(
    state: State<'_, AppState>,
    request: Wire<RestoreReportDraftRequest>,
) -> Result<Wire<ReportAsset>, String> {
    client(&state)?
        .restore_report_draft(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_report_retired(
    state: State<'_, AppState>,
    request: Wire<SetReportRetiredRequest>,
) -> Result<Wire<ReportAsset>, String> {
    client(&state)?
        .set_report_retired(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_report_asset(
    state: State<'_, AppState>,
    request: Wire<DeleteReportAssetRequest>,
) -> Result<Wire<ReportMutationResult>, String> {
    client(&state)?
        .delete_report_asset(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_report_personal_views(
    state: State<'_, AppState>,
    request: Wire<ReportAssetRef>,
) -> Result<Wire<GetReportPersonalViewsResponse>, String> {
    client(&state)?
        .get_report_personal_views(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn save_report_personal_view(
    state: State<'_, AppState>,
    request: Wire<SaveReportPersonalViewRequest>,
) -> Result<Wire<ReportPersonalView>, String> {
    client(&state)?
        .save_report_personal_view(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_report_personal_view(
    state: State<'_, AppState>,
    request: Wire<DeleteReportPersonalViewRequest>,
) -> Result<Wire<ReportMutationResult>, String> {
    client(&state)?
        .delete_report_personal_view(request.0)
        .await
        .map(Wire)
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn execute_report_dataset(
    state: State<'_, AppState>,
    request: Wire<ExecuteReportDatasetRequest>,
) -> Result<kompress_app::analytics::QueryResult, String> {
    let stream = client(&state)?
        .execute_report_dataset(request.0)
        .await
        .map_err(crate::commands::command_error)?;
    kompress_app::analytics::collect_result(stream)
        .await
        .map_err(crate::commands::command_error)
}
