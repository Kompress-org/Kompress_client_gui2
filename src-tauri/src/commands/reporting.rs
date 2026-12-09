use crate::state::AppState;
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
    request: ListReportAssetsRequest,
) -> Result<ListReportAssetsResponse, String> {
    client(&state)?
        .list_report_assets(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_report_asset(
    state: State<'_, AppState>,
    request: GetReportAssetRequest,
) -> Result<ReportAsset, String> {
    client(&state)?
        .get_report_asset(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn save_report_draft(
    state: State<'_, AppState>,
    request: SaveReportDraftRequest,
) -> Result<ReportAsset, String> {
    client(&state)?
        .save_report_draft(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn validate_report(
    state: State<'_, AppState>,
    request: ValidateReportRequest,
) -> Result<ReportAsset, String> {
    client(&state)?
        .validate_report(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn publish_report(
    state: State<'_, AppState>,
    request: PublishReportRequest,
) -> Result<ReportAsset, String> {
    client(&state)?
        .publish_report(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_report_versions(
    state: State<'_, AppState>,
    request: ReportAssetRef,
) -> Result<ListReportVersionsResponse, String> {
    client(&state)?
        .list_report_versions(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn restore_report_draft(
    state: State<'_, AppState>,
    request: RestoreReportDraftRequest,
) -> Result<ReportAsset, String> {
    client(&state)?
        .restore_report_draft(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_report_archived(
    state: State<'_, AppState>,
    request: SetReportArchivedRequest,
) -> Result<ReportAsset, String> {
    client(&state)?
        .set_report_archived(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_report_asset(
    state: State<'_, AppState>,
    request: DeleteReportAssetRequest,
) -> Result<ReportMutationResult, String> {
    client(&state)?
        .delete_report_asset(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_report_personal_views(
    state: State<'_, AppState>,
    request: ReportAssetRef,
) -> Result<GetReportPersonalViewsResponse, String> {
    client(&state)?
        .get_report_personal_views(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn save_report_personal_view(
    state: State<'_, AppState>,
    request: SaveReportPersonalViewRequest,
) -> Result<ReportPersonalView, String> {
    client(&state)?
        .save_report_personal_view(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_report_personal_view(
    state: State<'_, AppState>,
    request: DeleteReportPersonalViewRequest,
) -> Result<ReportMutationResult, String> {
    client(&state)?
        .delete_report_personal_view(request)
        .await
        .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn execute_report_dataset(
    state: State<'_, AppState>,
    request: ExecuteReportDatasetRequest,
) -> Result<kompress_app::analytics::QueryResult, String> {
    let stream = client(&state)?
        .execute_report_dataset(request)
        .await
        .map_err(crate::commands::command_error)?;
    kompress_app::analytics::collect_result(stream)
        .await
        .map_err(crate::commands::command_error)
}
