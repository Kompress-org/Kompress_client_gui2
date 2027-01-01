import { invoke } from "@/shared/api/transport";
import type * as Reports from "@/reporting/lib/contracts";
import type { Int64 } from "@/shared/utils/int64";

export const reportingApi = {
  getAnalyticsCatalog: (profileName: string) => invoke<any>("get_catalog", { profileName }),
  executeQuery: (profileName: string, sql: string, maxRows: number) =>
    invoke<Reports.QueryResult>("execute_query", { profileName, sql, maxRows }),
  listReportAssets: (profileName: string, includeRetired = false) =>
    invoke<{ assets: Reports.AssetSummary[]; can_manage: boolean }>("list_report_assets", { request: { profile_name: profileName, include_retired: includeRetired } }),
  getReportAsset: (asset: Reports.AssetRef, mode: Reports.ReadMode, version: Int64 = "0") =>
    invoke<Reports.Asset>("get_report_asset", { request: { asset, mode, version } }),
  saveReportDraft: (asset: Reports.AssetRef, expectedRevision: Int64, definition: Reports.Definition) =>
    invoke<Reports.Asset>("save_report_draft", { request: { asset, expected_revision: expectedRevision, definition } }),
  validateReport: (asset: Reports.AssetRef, expectedRevision: Int64) =>
    invoke<Reports.Asset>("validate_report", { request: { asset, expected_revision: expectedRevision } }),
  publishReport: (asset: Reports.AssetRef, expectedRevision: Int64) =>
    invoke<Reports.Asset>("publish_report", { request: { asset, expected_revision: expectedRevision } }),
  listReportVersions: (asset: Reports.AssetRef) =>
    invoke<{ versions: Reports.VersionSummary[] }>("list_report_versions", { request: asset }),
  restoreReportDraft: (asset: Reports.AssetRef, expectedRevision: Int64, version: Int64) =>
    invoke<Reports.Asset>("restore_report_draft", { request: { asset, expected_revision: expectedRevision, version } }),
  deleteReportAsset: (asset: Reports.AssetRef, expectedRevision: Int64) =>
    invoke<{ success: boolean }>("delete_report_asset", { request: { asset, expected_revision: expectedRevision } }),
  setReportRetired: (asset: Reports.AssetRef, expectedRevision: Int64, retired: boolean) =>
    invoke<Reports.Asset>("set_report_retired", { request: { asset, expected_revision: expectedRevision, retired } }),
  executeReportDataset: (request: Reports.ExecuteRequest) =>
    invoke<Reports.QueryResult>("execute_report_dataset", { request }),
  getReportPersonalViews: (asset: Reports.AssetRef) =>
    invoke<{ views: Reports.PersonalView[] }>("get_report_personal_views", { request: asset }),
  saveReportPersonalView: (asset: Reports.AssetRef, view: Reports.PersonalView) =>
    invoke<Reports.PersonalView>("save_report_personal_view", { request: { asset, view } }),
  deleteReportPersonalView: (asset: Reports.AssetRef, viewId: string, expectedRevision: Int64) =>
    invoke<{ success: boolean }>("delete_report_personal_view", { request: { asset, view_id: viewId, expected_revision: expectedRevision } }),
};
